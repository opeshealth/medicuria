/** The notice a hospital asks for before leave (setting leave_notice_days, sent with GET me/leave), in words for the person who asks. It refuses nothing. */
export const leaveNotice=(days:unknown,fr:boolean):string|null=>typeof days==="number"&&days>0
 ?fr?`Votre hôpital demande un préavis de ${days} jour${days>1?"s":""} avant un congé. Une demande plus tardive reste possible : la personne qui décide le voit.`
  :`Your hospital asks for ${days} day${days>1?"s":""} of notice before leave. You can still ask later than that: the person who decides sees it.`
 :null;
