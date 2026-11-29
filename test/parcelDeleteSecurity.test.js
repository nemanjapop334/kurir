const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert');
(async()=>{
 const module={exports:{}};
 const parcels=[{_id:'own',klijentId:'one',klijent:'shop1'},{_id:'foreign',klijentId:'two',klijent:'shop2'},{_id:'legacy',klijent:'shop1'},{_id:'same-name-foreign-id',klijentId:'two',klijent:'shop1'}];
 const source=fs.readFileSync(path.join(__dirname,'../controllers/paketController.js'),'utf8');
 vm.runInNewContext(source,{module,console,require(name){
  if(name==='mongoose')return {isValidObjectId:id=>parcels.some(p=>p._id===id)};
  if(name==='../models/paket')return {async findOneAndDelete(filter){return parcels.find(p=>p._id===filter._id&&(!filter.$or||filter.$or.some(rule=>typeof rule.klijentId==='object'?p.klijentId===undefined&&p.klijent===rule.klijent:p.klijentId===rule.klijentId)));}};
  return {};
 }});
 let status,body;
 const run=async(id,role='klijent')=>{status=200;body=null;await module.exports.paket_delete({params:{id},user:{_id:'one',username:'shop1',role}},{status(n){status=n;return this;},json(value){body=value;},send(){}});};
 await run('own');assert.strictEqual(status,200);assert.strictEqual(body.redirect,'/paket');
 await run('legacy');assert.strictEqual(status,200);
 await run('foreign');assert.strictEqual(status,404);
 await run('same-name-foreign-id');assert.strictEqual(status,404);
 await run('foreign','admin');assert.strictEqual(status,200);assert.strictEqual(body.redirect,'/paket/admin');
 await run('foreign','unknown');assert.strictEqual(status,403);
 await run('bad');assert.strictEqual(status,400);
 console.log('Single deletion checks passed: own/foreign parcels, legacy ownership, administrator and invalid IDs.');
})().catch(error=>{console.error(error);process.exitCode=1;});
