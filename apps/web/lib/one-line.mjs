/** Text of a box of several lines as one line, for the services that keep a reason or a message on one line and refuse a line break. */
export const oneLine=text=>text.split(/[\r\n]+/).map(line=>line.trim()).filter(Boolean).join("; ");
