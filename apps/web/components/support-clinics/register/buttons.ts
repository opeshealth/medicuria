/** Where the buttons of a record's page stand: the head keeps one main button and two others; what adds to a list stands on the card of that list. */
export type Placed={key:string;main?:boolean;/** The card (Part.id) that carries the button. */part?:string};

/** cards: the cards now on the page; undefined while they are still read, so that a button does not jump from one place to another. */
export function placeButtons<T extends Placed>(all:readonly T[],cards:readonly string[]|undefined):{head:T[];details:T[];onCard:(id:string)=>T[]}{
 const free=all.filter(x=>!x.part),others=free.filter(x=>!x.main),kept=new Set(others.slice(0,2));
 return {head:free.filter(x=>x.main||kept.has(x)),
  // No button is lost: what finds no room above, and what belongs to a card this reader does not get, stands on the first card.
  details:[...others.slice(2),...(cards?all.filter(x=>x.part&&!cards.includes(x.part)):[])],
  onCard:id=>all.filter(x=>x.part===id)};
}
