// The reception pages (?desk=). Kept apart from the pages themselves, so asking which page is open does not load them.
export const RECEPTION_PAGES=["identify","register","appointments","queue","patients","documents","messages","workday","tasks","handover","incidents","team","reports","help","stock"] as const;
export const RECEPTION_VIEWS=["arrivals","points","phone","screen",...RECEPTION_PAGES] as const;
