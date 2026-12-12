import path from 'node:path';
export default async function* receipt(events) {
  const rows=new Map();
  for await (const event of events) {
    if (!['test:pass','test:fail'].includes(event.type) || !event.data.file) continue;
    const file=path.relative(process.cwd(),event.data.file).replaceAll('\\','/');
    const row=rows.get(file) || {file,passed:0,failed:0,skipped:0,failures:[]};
    if(event.data.skip || event.data.todo) row.skipped++;
    else if(event.type==='test:pass') row.passed++;
    else {row.failed++;row.failures.push(event.data.name);}
    rows.set(file,row);
  }
  yield JSON.stringify([...rows.values()].sort((a,b)=>a.file.localeCompare(b.file)),null,2)+'\n';
}
