package org.medicuria.programmes;

import java.util.Optional;
import org.medicuria.programmes.Domain.Actor;

/**
 * Reads a view from an owner module's existing read API (for example M13 pharmacy stock, M22 stores or M19 billing). Nothing is copied or cached: the
 * page shows what the owner answered just now. Only a 200 answer with a JSON body counts; an owner that is not configured, not reachable, refuses, or
 * answers anything else gives an empty result, and the caller fails closed. Never called inside a database transaction.
 */
@FunctionalInterface
public interface OwnerReads {
 Optional<Object> read(Actor a,String module,String path);
}
