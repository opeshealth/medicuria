/**
 * What an empty chart or list on "My work" says. An empty box must not read as "nothing to do" while its lists are still on their way or
 * when one of them could not be read: that would be a wrong all-clear.
 */
export const emptyWords=({loading,unread},{loading:busy,notRead},none)=>loading?busy:unread?notRead:none;
