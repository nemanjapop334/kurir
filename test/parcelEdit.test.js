const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
function load(file, mocks) { const module = { exports: {} }; vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'), {module, Buffer, console, require: name => mocks[name] || require(name)}); return module.exports; }
(async () => {
    const { normalize } = load('services/paketService.js', { '../models/paket': {} });
    const body = { version:'2026-11-28T10:00:00.000Z',grad:'BG',cena:-100,adresa:'Nova adresa',telefon:'061234',napomena:'',ptt:0,klijent:'other' };
    let current, updated, lookup, status, payload, changed = true, owner, denyForeign = false;
    const handler = load('controllers/paketEditController.js', {
        mongoose:{isValidObjectId:id=>id==='parcel'},
        '../models/paket':{
            async findOne(filter){lookup=filter;if(denyForeign && filter.$or) return null;return current;},
            async findOneAndUpdate(filter,update,options){updated={filter,update,options};return changed?{_id:'parcel'}:null;},
        },
        '../models/user':{findById:async()=>owner,findOne:async()=>owner},
        '../services/paketService':{normalize},
    });
    const client = {_id:'client',username:'shop',role:'klijent',pttBG:300,pttNS:400};
    const run = async (user=client, data=body, id='parcel') => {
        status=200;payload=null;updated=null;
        await handler({user,body:data,params:{id}}, {status(n){status=n;return this;},json(value){payload=value;}});
    };
    current={klijentId:'client',klijent:'shop',grad:'BG',ptt:250};
    await run();assert.strictEqual(status,200);assert(lookup.$or);assert.strictEqual(lookup.$or[0].klijentId,'client');
    assert.strictEqual(updated.update.$set.ptt,250);assert.strictEqual(updated.update.$set.cena,-100);
    assert(!('klijent' in updated.update.$set));assert(!('externalId' in updated.update.$set));
    assert.strictEqual(updated.filter.updatedAt.toISOString(),body.version);
    await run(client,{...body,grad:'NS'});assert.strictEqual(updated.update.$set.ptt,400);
    owner={pttNS:555};await run({_id:'admin',role:'admin'}, {...body,grad:'NS'});assert.strictEqual(updated.update.$set.ptt,555);assert(!lookup.$or);
    denyForeign=true;await run();assert.strictEqual(status,404);assert.strictEqual(updated,null);
    await run({_id:'admin',role:'admin'});assert.strictEqual(status,200);denyForeign=false;
    current=null;await run();assert.strictEqual(status,404);assert.strictEqual(updated,null);
    current={grad:'BG',ptt:250};changed=false;await run();assert.strictEqual(status,409);changed=true;
    await run(client,{...body,grad:'PA'});assert.strictEqual(status,400);assert.strictEqual(updated,null);
    await run(client,body,'bad');assert.strictEqual(status,400);
    await run(client,{...body,version:''});assert.strictEqual(status,400);
    const auth=load('middleware/parcelEditAuth.js',{'./csrf':require('../middleware/csrf')});let next=false;
    auth({method:'PATCH',isAuthenticated:()=>true,get:()=> 'abc',session:{csrfToken:'abc'}},{},()=>{next=true;});assert(next);
    auth({method:'PATCH',isAuthenticated:()=>true,get:()=> 'wrong',session:{csrfToken:'abc'}},{status(n){assert.strictEqual(n,403);return this;},json(){}},()=>assert.fail('Bad CSRF accepted'));
    console.log('Parcel edit checks passed: ownership filters, admin, pricing, negative price, allowed fields, conflict, validation and CSRF.');
})().catch(error=>{console.error(error);process.exitCode=1;});
