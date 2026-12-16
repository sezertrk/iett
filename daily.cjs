// Run in an archive checkout. Keep the newest state of each trip across snapshots.
const {execFileSync}=require('node:child_process'),fs=require('node:fs');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:64000000});
const days=new Map(), latest=JSON.parse(fs.readFileSync('record.json'));
const day=t=>new Date(t+10800000).toISOString().slice(0,10);
const cutoff=day(latest.time-86400000);
for(const rev of git('rev-list','--max-count=320','HEAD').trim().split('\n')){
 const snapshot=JSON.parse(git('show',rev+':record.json'));
 for(const t of snapshot.rows){
  const d=day(t.start);
  if(d<cutoff)continue;
  if(!days.has(d))days.set(d,new Map());
  const rows=days.get(d);
  if(!rows.has(t.key)||rows.get(t.key).last<t.last)rows.set(t.key,t);
 }
 if(day(snapshot.time)<cutoff)break;
}
for(const [d,rows] of days){
 const file='iett-'+d+'.json';
 fs.writeFileSync(file,JSON.stringify({day:d,time:latest.time,rows:[...rows.values()]}));
 console.log(file,rows.size);
}
