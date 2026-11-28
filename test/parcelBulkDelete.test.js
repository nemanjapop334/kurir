const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert');
(async()=>{
 const module={exports:{}};let filter,called;
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../controllers/paketBulkDeleteController.js'),'utf8'),{module,console,require:name=>name==='mongoose'?{isValidObjectId:id=>['one','two'].includes(id)}:{deleteMany:async value=>{filter=value;called=true;return {deletedCount:2};}}});
 let status,payload;
 const run=async(ids,role='klijent')=>{called=false;status=200;await module.exports({body:{ids},user:{role,_id:'client',username:'shop'}},{status(n){status=n;return this;},json(value){payload=value;}});};
 await run(['one','two','one']);assert.strictEqual(status,200);assert.strictEqual(filter._id.$in.length,2);assert.strictEqual(filter.$or[0].klijentId,'client');assert.strictEqual(filter.$or[1].klijent,'shop');assert.strictEqual(filter.$or[1].klijentId.$exists,false);assert.strictEqual(payload.deletedCount,2);
 await run(['one'],'admin');assert(!filter.$or);
 for(const ids of [[],null,['invalid'],Array(501).fill('one')]){await run(ids);assert.strictEqual(status,400);assert(!called);}
 await run(['one'],'unknown');assert.strictEqual(status,403);assert(!called);
 console.log('Bulk deletion checks passed: IDs, limit, deduplication, ownership and administrator.');
})().catch(error=>{console.error(error);process.exitCode=1;});
