-- MEDICURIA V1953 (operations-core) - refused goods can be delivered again on the same order, and are never paid.
-- Until now an order counted what was delivered, not what was accepted: ten boxes of which three were refused closed the order at ten, and the supplier's
-- replacement was refused as "more than ordered". Goods refused at the inspection after the delivery even stayed in the value the invoice is compared with.
--  * m21_receipt_line_accepted: what was really accepted of a receipt line - nothing once the inspection refused it;
--  * m21_line_to_receive: what may still arrive of an order line. Setting M21 replacement_of_rejected_goods_allowed (1 as shipped): the ordered quantity less
--    what was accepted; once the order is closed only what replaces refused goods, and each refused piece once (replacement marks what came after the closing). 0: as before, every delivered piece counts;
--  * the same rule on procurement_receipt_lines, so nobody passes it by writing straight to the table.
--  * m21_payment_limit: goods can be refused after the invoice was matched. From then on no more is paid than the goods accepted are worth (and the match
--    tolerance) until the replacement is accepted. Read where a match is needed before a payment (setting supplier_payment_needs_match).
-- An order still has one invoice, and it is matched with the goods accepted, which never exceed the order: a replacement is never paid twice.
BEGIN;
ALTER TABLE medicuria_operations.procurement_receipt_lines ADD COLUMN replacement boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.procurement_receipt_lines.replacement IS 'Arrived after the order was closed, for goods that had been refused; written by the database';
CREATE FUNCTION medicuria_operations.m21_receipt_line_accepted(p_cell uuid,p_facility uuid,p_receipt uuid,p_line integer,p_accepted bigint) RETURNS bigint LANGUAGE sql STABLE AS $f$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM medicuria_operations.stock_intake_holds h WHERE h.cell_id=p_cell AND h.facility_id=p_facility AND h.receipt_id=p_receipt
  AND h.line_no=p_line AND h.state='REJECTED') THEN 0 ELSE p_accepted END
$f$;
CREATE FUNCTION medicuria_operations.m21_line_to_receive(p_cell uuid,p_facility uuid,p_item uuid,p_line integer) RETURNS bigint LANGUAGE sql STABLE AS $f$
 SELECT GREATEST(0,CASE
   WHEN medicuria_operations.hospital_setting(p_cell,p_facility,'M21','replacement_of_rejected_goods_allowed',1)=0 THEN CASE WHEN q.status='ORDERED' THEN l.quantity-g.came ELSE 0 END
   WHEN q.status='ORDERED' THEN l.quantity-g.kept
   ELSE LEAST(l.quantity-g.kept,g.refused-g.replaced) END)::bigint
  FROM medicuria_operations.procurement_lines l JOIN medicuria_operations.items q ON q.cell_id=l.cell_id AND q.facility_id=l.facility_id AND q.id=l.item_id
  CROSS JOIN LATERAL (SELECT COALESCE(sum(r.quantity_received),0) AS came,
    COALESCE(sum(medicuria_operations.m21_receipt_line_accepted(r.cell_id,r.facility_id,r.receipt_id,r.line_no,r.quantity_accepted)),0) AS kept,
    COALESCE(sum(r.quantity_received-medicuria_operations.m21_receipt_line_accepted(r.cell_id,r.facility_id,r.receipt_id,r.line_no,r.quantity_accepted)) FILTER (WHERE NOT r.replacement),0) AS refused,
    COALESCE(sum(medicuria_operations.m21_receipt_line_accepted(r.cell_id,r.facility_id,r.receipt_id,r.line_no,r.quantity_accepted)) FILTER (WHERE r.replacement),0) AS replaced
   FROM medicuria_operations.procurement_receipt_lines r WHERE r.cell_id=l.cell_id AND r.facility_id=l.facility_id AND r.item_id=l.item_id AND r.line_no=l.line_no) g
  WHERE l.cell_id=p_cell AND l.facility_id=p_facility AND l.item_id=p_item AND l.line_no=p_line
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_receipt_line_accepted(uuid,uuid,uuid,integer,bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.m21_line_to_receive(uuid,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m21_receipt_line_accepted(uuid,uuid,uuid,integer,bigint) TO medicuria_operations_runtime;
GRANT EXECUTE ON FUNCTION medicuria_operations.m21_line_to_receive(uuid,uuid,uuid,integer) TO medicuria_operations_runtime;

CREATE FUNCTION medicuria_operations.m21_not_more_than_ordered() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('m21-receipt|'||NEW.cell_id||'|'||NEW.facility_id||'|'||NEW.item_id||'|'||NEW.line_no,0));
 IF NEW.quantity_received>medicuria_operations.m21_line_to_receive(NEW.cell_id,NEW.facility_id,NEW.item_id,NEW.line_no) THEN
  RAISE EXCEPTION 'over_receipt' USING ERRCODE='23514';
 END IF;
 NEW.replacement:=EXISTS(SELECT 1 FROM medicuria_operations.items i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.id=NEW.item_id AND i.status<>'ORDERED');
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_not_more_than_ordered() FROM PUBLIC;
CREATE TRIGGER m21_not_more_than_ordered BEFORE INSERT ON medicuria_operations.procurement_receipt_lines
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_not_more_than_ordered();

-- The most that may be paid on the invoice of an order of which goods were refused after the delivery, or for which a credit note was received: the supplier
-- does not get money for goods it took back. NULL: neither, the invoice itself is the limit. Goods both refused and credited are taken off once.
CREATE FUNCTION medicuria_operations.m21_payment_limit(p_cell uuid,p_facility uuid,p_item uuid) RETURNS bigint LANGUAGE sql STABLE AS $f$
 WITH line AS (SELECT l.line_no,l.unit_price_minor::numeric AS price,
   COALESCE(sum(r.quantity_accepted),0) AS gross,
   COALESCE(sum(medicuria_operations.m21_receipt_line_accepted(r.cell_id,r.facility_id,r.receipt_id,r.line_no,r.quantity_accepted)),0) AS net,
   (SELECT COALESCE(sum(t.quantity),0) FROM medicuria_operations.procurement_returns t WHERE t.cell_id=l.cell_id AND t.facility_id=l.facility_id AND t.item_id=l.item_id
     AND t.line_no=l.line_no AND t.credit_state='RECEIVED') AS credited
  FROM medicuria_operations.procurement_lines l LEFT JOIN medicuria_operations.procurement_receipt_lines r ON r.cell_id=l.cell_id AND r.facility_id=l.facility_id
   AND r.item_id=l.item_id AND r.line_no=l.line_no
  WHERE l.cell_id=p_cell AND l.facility_id=p_facility AND l.item_id=p_item GROUP BY l.cell_id,l.facility_id,l.item_id,l.line_no,l.unit_price_minor),
 t AS (SELECT sum(net*price) AS kept,sum(GREATEST(credited-(gross-net),0)*price) AS credit,bool_or(net<gross) AS refused,bool_or(credited>gross-net) AS back FROM line)
 SELECT CASE WHEN t.refused OR t.back THEN GREATEST(0,floor(LEAST(
   (SELECT v.amount_minor::numeric FROM medicuria_operations.procurement_invoices v WHERE v.cell_id=p_cell AND v.facility_id=p_facility AND v.item_id=p_item),
   CASE WHEN t.refused THEN t.kept+(SELECT o.amount_minor FROM medicuria_operations.procurement_orders o WHERE o.cell_id=p_cell AND o.facility_id=p_facility AND o.item_id=p_item)::numeric
    *medicuria_operations.hospital_setting(p_cell,p_facility,'M21','match_tolerance_percent',2)/100 END)-t.credit))::bigint END FROM t
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_payment_limit(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m21_payment_limit(uuid,uuid,uuid) TO medicuria_operations_runtime;
CREATE FUNCTION medicuria_operations.m21_refused_goods_are_not_paid() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE most bigint; paid bigint;
BEGIN
 IF NEW.reverses_payment_id IS NOT NULL OR medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M21','supplier_payment_needs_match',1)=0 THEN RETURN NEW; END IF;
 SELECT medicuria_operations.m21_payment_limit(v.cell_id,v.facility_id,v.item_id) INTO most FROM medicuria_operations.procurement_invoices v
  WHERE v.cell_id=NEW.cell_id AND v.facility_id=NEW.facility_id AND v.invoice_ref=NEW.invoice_ref;
 IF most IS NULL THEN RETURN NEW; END IF;
 SELECT COALESCE(sum(p.amount_minor),0) INTO paid FROM medicuria_operations.procurement_supplier_payments p
  WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.invoice_ref=NEW.invoice_ref;
 IF paid+NEW.amount_minor>most THEN RAISE EXCEPTION 'supplier_payment_goods_refused' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m21_refused_goods_are_not_paid() FROM PUBLIC;
CREATE TRIGGER m21_refused_goods_are_not_paid BEFORE INSERT ON medicuria_operations.procurement_supplier_payments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_refused_goods_are_not_paid();
COMMIT;
