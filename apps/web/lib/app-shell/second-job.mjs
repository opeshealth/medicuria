/**
 * Does this person hold a second job? Some drawn menus are the whole work of one job, so they have no "All my pages". The sign-in names only the first job
 * of a person, and the pages of the second one would then be found with Ctrl + K alone.
 *
 * For each of those menus: rights that no holder of its own job has, and of which every other job holds at least one. Whoever holds one of them was
 * given more than that job. tests/second_job_pages.test.mjs compares the lists with the rights of all jobs. Words of a menu only: it grants nothing.
 */
const OTHER_JOB_RIGHTS=Object.freeze({
 // Doctor.
 R01:["m23:read","m19:read","m21:read","m24:leave_read","consultation:arrival","m14:handover","m26:delivery_read","death:mortuary_read","gov:read","m15:administer","m17:approve_config","m18:read","m24:attendance_read"],
 // Reception.
 R08:["m22:read","m23:read","m19:read","m24:roster_read","allergy:read","authority:read","attachment:withdraw-consent","m26:ack_record"],
 // Pharmacist.
 R11:["patient:search","m23:read","m24:roster_read","m21:create","m26:delivery_read","m31:print","m14:anaesthesia","m21:receive"],
 // Laboratory.
 R15:["m23:read","allergy:read","m19:read","m24:roster_read","authority:read","m18:read","m21:read","m26:ack_record"],
});
/** menu: the drawn menu of the first job; permissions: every right the services listed for this sign-in. A right that could not be read says nothing. */
export function holdsSecondJob(menu,permissions){
 const marks=typeof menu==="string"&&Object.hasOwn(OTHER_JOB_RIGHTS,menu)?OTHER_JOB_RIGHTS[menu]:null;
 if(!marks)return false;
 const held=new Set(permissions??[]);
 return marks.some(right=>held.has(right));
}
