/** M31 RETENTION_CODE item fields within the bounds of V071 (code pattern, 1..100000 months) and a hospital ceiling of 100 years; null when invalid. */
const CODE=/^[A-Za-z0-9_.:/-]{1,160}$/;
export function retentionFields(f:Record<string,string>):Record<string,unknown>|null{
 const code=(f.code??"").trim(),basis=(f.basis??"").trim(),title=(f.title??"").trim()||code,months=(f.months??"").trim();
 if(!CODE.test(code)||!/^\d{1,4}$/.test(months)||Number(months)<1||Number(months)>1200||basis.length<1||basis.length>160||title.length>160)return null;
 return {title,retentionCode:code,retentionPeriodMonths:Number(months),reviewBasisRef:basis};
}
