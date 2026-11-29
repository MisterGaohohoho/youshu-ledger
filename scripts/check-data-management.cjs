'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{for(const width of [320,393,430]){
  const page=await browser.newPage({viewport:{width,height:852},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.route('https://**',r=>r.abort());
  await page.addInitScript(()=>{
   const now=Date.now(),uid='12345678-1234-1234-1234-123456789abc';
   window.mockBatch={uid,fileName:'合成微信账单 <img src=x onerror=alert(1)>.xlsx',source:'微信',importedAt:now,from:now-86400000,through:now,created:251,review:1,updated:2,duplicates:8,invalid:0,remaining:251};
   window.storageState={bytes:550*1048576,maxBytes:500*1048576,protectedBytes:0,count:251};
   window.previewCalls=[];window.deletion=null;window.failStorage=false;
   window.mockCategories={expense:['保留分类','同名分类','<img src=x onerror=alert(1)>',...Array.from({length:27},(_,i)=>`自定义分类${i+1}／这是用于检查长名称换行的分类`)],income:['同名分类','收入保留分类']};
   window.categoryDeletes=[];window.failCategoryDelete=false;window.categoryOrders=[];window.failCategoryOrder=false;
   window.LedgerNative={
    unifiedSnapshot(){return JSON.stringify({ok:true,records:[],channels:{ocr:{enabled:false}},accounts:[],customCategories:mockCategories,automatic:{applications:[]},pendingDeletion:deletion,screenshotStorage:storageState,ledgerView:{hasMore:false,summary:{}}})},
    addCategory(name,type){if(!mockCategories[type].includes(name))mockCategories[type].push(name);return '{"ok":true}'},
    reorderCategories(json,type){if(failCategoryOrder){failCategoryOrder=false;return '{"ok":false,"error":"合成排序失败，请重试"}'}const names=JSON.parse(json);if(names.length!==mockCategories[type].length||new Set(names).size!==names.length||names.some(name=>!mockCategories[type].includes(name)))return '{"ok":false,"error":"分类列表已变更"}';categoryOrders.push({names,type});mockCategories[type]=names;return '{"ok":true}'},
    deleteCategories(json,type){if(failCategoryDelete){failCategoryDelete=false;return '{"ok":false,"error":"合成删除失败，请重试"}'}const names=JSON.parse(json),before=mockCategories[type].length;categoryDeletes.push({names,type});mockCategories[type]=mockCategories[type].filter(name=>!names.includes(name));return JSON.stringify({ok:true,deleted:before-mockCategories[type].length})},
    importHistory(offset){return JSON.stringify({ok:true,items:offset?[]:[mockBatch],hasMore:false})},
    importBatchDetail(id,offset){return JSON.stringify({ok:true,batch:mockBatch,hasMore:offset+100<mockBatch.remaining,rows:Array.from({length:Math.min(100,mockBatch.remaining-offset)},(_,i)=>({id:offset+i+1,merchant:'合成长名称商户 '+i,at:now,amount:100,direction:'EXPENSE',state:i===0?'REVIEW':'POSTED'}))})},
    previewBatchDelete(request){previewCalls.push(JSON.parse(request));return JSON.stringify({ok:true,token:'batch-plan',batch:mockBatch,count:251,income:0,expense:25100,reviewCount:1,editedCount:2})},
    deleteBatch(){mockBatch.remaining=0;deletion={ok:true,id:1,batchId:uid,count:251,expiresAt:now+60000};return JSON.stringify(deletion)},
    undoDeleteBatch(){mockBatch.remaining=251;deletion=null;return '{"ok":true}'},
    screenshotStorageInfo(){return JSON.stringify({...storageState,ok:true})},
    previewScreenshotLimit(n){window.requestedLimit=n;return JSON.stringify({...storageState,ok:true,token:'storage-plan',proposedBytes:n*1048576,removeCount:n<550?10:0,removeBytes:Math.max(0,550-n)*1048576,projectedBytes:Math.min(550,n)*1048576})},
    applyScreenshotLimit(){if(failStorage){failStorage=false;return JSON.stringify({ok:false,error:'截图状态已变化，请重新核对清理范围'})}const before=storageState.bytes;storageState.bytes=Math.min(before,requestedLimit*1048576);storageState.maxBytes=requestedLimit*1048576;return JSON.stringify({ok:true,storage:{...storageState,freedBytes:before-storageState.bytes}})},
    remember(){}
   };
  });
  await page.goto(pathToFileURL(path.resolve(__dirname,'../app/src/main/assets/web/index.html')).href);
  await page.evaluate(()=>document.fonts.ready);await page.evaluate(()=>go('settings'));
  await page.locator('#backup').click();await page.locator('#import-history').click();
  assert.match(await page.locator('#import-history-list').textContent(),/251/);assert.equal(await page.locator('#import-history-list img').count(),0);
  await page.locator('[data-import-batch]').click();assert.equal(await page.locator('.management-bill').count(),100);
  await page.locator('#import-batch-more').click();await page.locator('#import-batch-more').click();assert.equal(await page.locator('.management-bill').count(),251);
  await page.locator('#import-batch-delete').click();assert.match(await page.locator('#sheet-title').textContent(),/251/);assert.match(await page.locator('#sheet-content').textContent(),/2 笔导入后有修改/);
  assert.equal(await page.evaluate(()=>previewCalls[0].all),true);
  await page.locator('#import-delete-cancel').click();assert.equal(await page.evaluate(()=>mockBatch.remaining),251);
  await page.locator('#import-batch-delete').click();await page.locator('#import-delete-confirm').click();
  await page.getByRole('button',{name:'整批撤销',exact:true}).click();assert.equal(await page.evaluate(()=>mockBatch.remaining),251);
  await page.locator('#screenshot-storage').click();await page.locator('#screenshot-limit').fill('49');await page.locator('#storage-save').click();
  assert.equal(await page.locator('#screenshot-limit').isVisible(),true);
  await page.locator('[data-storage-preset="300"]').click();await page.locator('#storage-save').click();
  assert.match(await page.locator('#sheet-content').textContent(),/250 MiB/);await page.locator('#storage-cancel').click();assert.equal(await page.evaluate(()=>storageState.maxBytes),500*1048576);
  await page.locator('#screenshot-limit').fill('1024');await page.locator('#storage-save').click();await page.locator('#storage-confirm').click();
  assert.equal(await page.locator('#screenshot-limit').inputValue(),'1024');assert.match(await page.locator('#screenshot-storage-summary').textContent(),/1,024/);
  await page.evaluate(()=>failStorage=true);await page.locator('#storage-clean').click();await page.locator('#storage-confirm').click();
  assert.equal(await page.locator('#screenshot-limit').isVisible(),true);assert.match(await page.locator('.toast').textContent(),/状态已变化/);
  await page.evaluate(()=>LedgerUI.event('fontScale',1.5));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(process.env.UI_SCREENSHOTS){fs.mkdirSync(process.env.UI_SCREENSHOTS,{recursive:true});await page.screenshot({path:path.join(process.env.UI_SCREENSHOTS,`storage-${width}.png`)});}
  await page.evaluate(()=>{closeSheet();DataManagement.history()});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  if(process.env.UI_SCREENSHOTS)await page.screenshot({path:path.join(process.env.UI_SCREENSHOTS,`imports-${width}.png`)});
  await checkCategorySorting(page,width);
  await checkCategories(page,width);
  assert.deepEqual(errors,[]);console.log(`PASS ${width}: category mouse/touch/keyboard sorting, edge scrolling, cancellation, save failures, bulk selection, direction isolation, imports and storage management`);
  await page.close();
 }}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

async function checkCategorySorting(page,width){
 await page.evaluate(()=>{closeSheet(false);LedgerUI.event('fontScale',1);beginManual();$('manage-category').click()});
 const original=await page.evaluate(()=>mockCategories.expense.slice()),income=await page.evaluate(()=>mockCategories.income.slice());
 const domOrder=()=>page.locator('[data-category-name]').evaluateAll(rows=>rows.map(row=>row.dataset.categoryName));
 const handle=()=>page.locator('.category-drag-handle').first();
 await page.locator('#new-category-name').fill('排序时保留草稿');
 async function startMouseDrag(){
  await handle().scrollIntoViewIfNeeded();
  const first=await handle().boundingBox(),target=await page.locator('[data-category-name]').nth(2).boundingBox();
  await page.mouse.move(first.x+first.width/2,first.y+first.height/2);await page.mouse.down();
  await page.mouse.move(first.x+first.width/2,target.y+target.height-4,{steps:8});
 }
 await startMouseDrag();await page.mouse.up();
 const moved=[original[1],original[2],original[0],...original.slice(3)];
 assert.deepEqual(await page.evaluate(()=>mockCategories.expense),moved);
 assert.deepEqual(await domOrder(),moved);
 assert.equal(await page.locator('#new-category-name').inputValue(),'排序时保留草稿');
 assert.equal(await page.evaluate(()=>categoryOrders.length),1);
 await page.evaluate(()=>{closeSheet(false);$('manage-category').click()});
 assert.deepEqual(await domOrder(),moved,'Reopening must use the persisted order');
 // A reopened sheet is hidden until its first rendering frame; focus() does
 // not wait for visibility and would otherwise send the key to the document.
 await handle().waitFor({state:'visible'});await handle().focus();
 assert.equal(await handle().evaluate(e=>document.activeElement===e),true,'Keyboard ordering must target the visible handle');
 await page.keyboard.press('ArrowDown');
 const keyboard=await domOrder();assert.equal(keyboard[1],moved[0]);
 const calls=await page.evaluate(()=>categoryOrders.length);
 await page.evaluate(()=>failCategoryOrder=true);await page.keyboard.press('ArrowUp');
 assert.deepEqual(await domOrder(),keyboard,'A failed save must restore the stored order');
 assert.match(await page.locator('.toast').textContent(),/排序失败/);
 await startMouseDrag();await page.keyboard.press('Escape');await page.mouse.up();
 assert.equal(await page.locator('#sheet').evaluate(e=>e.open),true);
 assert.deepEqual(await domOrder(),keyboard);assert.equal(await page.evaluate(()=>categoryOrders.length),calls);
 await startMouseDrag();await page.evaluate(()=>window.dispatchEvent(new PointerEvent('pointercancel')));await page.mouse.up();
 assert.deepEqual(await domOrder(),keyboard);assert.equal(await page.evaluate(()=>categoryOrders.length),calls);
 // Real touch input checks Android-style pointer capture and edge autoscrolling.
 await handle().scrollIntoViewIfNeeded();
 const start=await handle().boundingBox(),list=await page.locator('#custom-category-list').boundingBox();
 const client=await page.context().newCDPSession(page),x=start.x+start.width/2;
 await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:start.y+start.height/2}]});
 await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:list.y+list.height-3}]});
 await page.waitForFunction(()=>document.getElementById('custom-category-list').scrollTop>100,{},{timeout:4000});
 await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await client.detach();
 assert.equal(await page.evaluate(()=>categoryOrders.length),calls+1);
 const touched=await domOrder();assert(touched.indexOf(keyboard[0])>2,'Dragging at the bottom must reach later rows');
 assert.deepEqual(await page.evaluate(()=>mockCategories.income),income);
 assert.deepEqual(await page.evaluate(()=>categoryOptions().slice(expenseCategories.length).map(c=>c[0])),touched);
 await page.locator('.category-drag-handle').first().scrollIntoViewIfNeeded();
 if(process.env.UI_SCREENSHOTS)await page.screenshot({path:path.join(process.env.UI_SCREENSHOTS,`category-sort-${width}.png`)});
 await page.evaluate(()=>LedgerUI.event('fontScale',1.5));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 if(process.env.UI_SCREENSHOTS)await page.screenshot({path:path.join(process.env.UI_SCREENSHOTS,`category-sort-large-${width}.png`)});
 await page.evaluate(order=>{LedgerNative.reorderCategories(JSON.stringify(order),'expense');refresh();closeSheet(false)},original);
}

async function checkCategories(page,width){
 await page.evaluate(()=>{closeSheet(false);LedgerUI.event('fontScale',1);beginManual();manualCategory='同名分类';drawCategories();$('manual-amount').value='12.34';$('manual-note').value='保留输入';$('manage-category').click()});
 assert.equal(await page.locator('#custom-category-list .sheet-row').count(),30);
 assert.equal(await page.locator('#custom-category-list img').count(),0);
 await page.locator('#new-category-name').fill('未提交分类');
 await page.locator('#category-batch-toggle').click();
 assert.equal(await page.locator('#category-create-form').isVisible(),false);
 assert.equal(await page.locator('#category-delete-selected').isDisabled(),true);
 await page.locator('[data-category-select]').nth(1).check();
 assert.equal(await page.locator('#category-selection-count').textContent(),'已选 1 个');
 await page.locator('#category-batch-toggle').click();
 assert.equal(await page.locator('#new-category-name').inputValue(),'未提交分类');
 await page.locator('#category-batch-toggle').click();
 assert.equal(await page.locator('#category-delete-selected').isDisabled(),true,'Exiting bulk mode clears selection');
 await page.locator('#category-select-all').click();
 assert.equal(await page.locator('#category-selection-count').textContent(),'已选 30 个');
 await page.locator('#category-select-all').click();
 assert.equal(await page.locator('#category-delete-selected').isDisabled(),true);
 await page.locator('#category-select-all').click();
 await page.locator('[data-category-select]').first().uncheck();
 assert.equal(await page.locator('#category-selection-count').textContent(),'已选 29 个');
 await page.locator('[data-category-select]').last().scrollIntoViewIfNeeded();
 await assertCategoryLayout(page,width);
 if(process.env.UI_SCREENSHOTS)await page.screenshot({path:path.join(process.env.UI_SCREENSHOTS,`categories-${width}.png`)});
 await page.locator('#category-delete-selected').click();
 assert.equal(await page.locator('#sheet-title').textContent(),'删除 29 个支出分类？');
 assert.match(await page.locator('#sheet-content').textContent(),/历史账单保留原分类/);
 assert.equal(await page.locator('#sheet-content img').count(),0);
 await page.locator('#category-delete-cancel').click();
 assert.equal(await page.locator('[data-category-select]:checked').count(),29);
 assert.equal(await page.evaluate(()=>categoryDeletes.length),0);
 await page.evaluate(()=>LedgerUI.event('fontScale',1.5));
 await assertCategoryLayout(page,width);
 if(process.env.UI_SCREENSHOTS)await page.screenshot({path:path.join(process.env.UI_SCREENSHOTS,`categories-large-${width}.png`)});
 await page.evaluate(()=>failCategoryDelete=true);
 await page.locator('#category-delete-selected').click();await page.locator('#category-delete-confirm').click();
 assert.equal(await page.evaluate(()=>mockCategories.expense.length),30,'Failed deletion keeps the whole selection intact');
 assert.equal(await page.locator('#category-delete-confirm').isEnabled(),true);
 await page.locator('#category-delete-confirm').click();
 assert.deepEqual(await page.evaluate(()=>mockCategories.expense),['保留分类']);
 assert.deepEqual(await page.evaluate(()=>mockCategories.income),['同名分类','收入保留分类']);
 assert.equal(await page.evaluate(()=>manualCategory),'餐饮');
 assert.equal(await page.locator('#manual-amount').inputValue(),'12.34');
 assert.equal(await page.locator('#manual-note').inputValue(),'保留输入');
 await page.locator('[data-remove-category]').click();
 await page.locator('#category-delete-cancel').click();assert.equal(await page.evaluate(()=>mockCategories.expense.length),1);
 await page.locator('[data-remove-category]').click();await page.locator('#category-delete-confirm').click();
 assert.equal(await page.locator('#category-batch-toggle').isDisabled(),true);assert.match(await page.locator('.category-manager-empty').textContent(),/暂无自定义分类/);
 await page.locator('#new-category-name').fill('新增分类');await page.locator('#save-category').click();
 await page.waitForFunction(()=>!document.getElementById('sheet').open);
 assert.deepEqual(await page.evaluate(()=>mockCategories.expense),['新增分类']);
 assert.equal(await page.evaluate(()=>manualCategory),'新增分类');
 await page.evaluate(()=>{$('manual-type').querySelector('[data-type="income"]').click();$('manage-category').click()});
 await page.locator('#category-batch-toggle').click();
 assert.equal(await page.locator('#category-delete-selected').isDisabled(),true);
 await page.locator('#category-select-all').click();await page.locator('#category-delete-selected').click();
 assert.equal(await page.locator('#sheet-title').textContent(),'删除 2 个收入分类？');
 await page.locator('#category-delete-confirm').click();
 assert.deepEqual(await page.evaluate(()=>mockCategories.expense),['新增分类']);
 assert.deepEqual(await page.evaluate(()=>mockCategories.income),[]);
 await page.evaluate(()=>{closeSheet(false);$('manage-category').click()});
 assert.equal(await page.locator('#category-batch-toggle').isDisabled(),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.evaluate(()=>{closeSheet(false);showSheet('其他面板','<p>正常内容</p>')});
 assert.equal(await page.locator('#sheet').evaluate(e=>e.classList.contains('category-manager-sheet')),false);
}

async function assertCategoryLayout(page,width){
 const layout=await page.evaluate(()=>{
  const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height}};
  const list=document.getElementById('custom-category-list');
  return {sheet:box('sheet'),list:box('custom-category-list'),button:box('category-delete-selected'),all:box('category-select-all'),height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth,scrolls:list.scrollHeight>list.clientHeight};
 });
 assert.equal(layout.overflow,false);assert.equal(layout.scrolls,true);
 assert(layout.list.height>80,'The list must remain scrollable');
 for(const box of [layout.button,layout.all])assert(box.left>=0&&box.right<=width&&box.top>=layout.sheet.top&&box.bottom<=layout.height&&box.height>=44,'Selection actions must remain reachable');
}
