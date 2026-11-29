/* Category picker management keeps historical bill categories intact. */
const CategoryManagement=(()=>{
 let stopSorting=()=>{};
 function open(type){
  stopSorting();
  const label=type==='income'?'收入':'支出',selected=new Set();
  let bulk=false,newName='',scrollTop=0,sortStatus='';
  const names=()=>customCategories[type]||[];
  function captureState(){
   if($('new-category-name'))newName=$('new-category-name').value;
   if($('custom-category-list'))scrollTop=$('custom-category-list').scrollTop;
  }
  function render(){
   stopSorting();
   const options=names();
   [...selected].forEach(name=>{if(!options.includes(name))selected.delete(name)});
   if(!options.length)bulk=false;
   showSheet('管理分类',`<div class="category-manager">
    <form id="category-create-form" ${bulk?'hidden':''}>
     <label class="sheet-copy" for="new-category-name">新增${label}分类</label>
     <input class="month-input" id="new-category-name" maxlength="40" placeholder="分类名称" autocomplete="off" value="${escapeText(newName)}"/>
     <div class="sheet-actions"><button type="button" id="category-close">取消</button><button type="submit" class="primary" id="save-category">添加分类</button></div>
    </form>
    <div class="category-manager-toolbar"><span>自定义${label}分类 · ${options.length} 个</span><button type="button" id="category-batch-toggle" aria-pressed="${bulk}" ${options.length?'':'disabled'}>${bulk?'完成':'批量管理'}</button></div>
    <p id="category-order-hint" class="category-order-hint" ${bulk||options.length<2?'hidden':''}>按住左侧拖动排序，松手自动保存</p>
    <div id="custom-category-list" class="category-manager-list" role="group" aria-label="自定义${label}分类">
     ${options.map(name=>bulk?`<label class="sheet-row category-manager-choice"><input type="checkbox" data-category-select="${escapeText(name)}" ${selected.has(name)?'checked':''}/><span>${escapeText(name)}</span></label>`:
      `<div class="sheet-row category-manager-row" data-category-name="${escapeText(name)}"><button type="button" class="category-drag-handle" aria-label="拖动排序 ${escapeText(name)}" aria-describedby="category-order-hint" ${options.length<2?'disabled':''}><i class="fa-solid fa-grip-vertical" aria-hidden="true"></i></button><span>${escapeText(name)}</span><button type="button" data-remove-category="${escapeText(name)}" aria-label="删除分类 ${escapeText(name)}">删除</button></div>`).join('')||'<p class="category-manager-empty">暂无自定义分类，可在上方添加</p>'}
    </div>
    <span class="category-order-status" role="status" aria-live="polite">${escapeText(sortStatus)}</span>
    <div class="category-batch-actions" ${bulk?'':'hidden'}><div class="category-selection-summary"><span id="category-selection-count" role="status" aria-live="polite"></span><button type="button" id="category-select-all"></button></div><button type="button" class="category-delete-button" id="category-delete-selected"></button></div>
   </div>`);
   $('sheet').classList.add('category-manager-sheet');
   $('custom-category-list').scrollTop=scrollTop;
   $('category-close').onclick=()=>closeSheet();
   $('category-create-form').onsubmit=event=>{
    event.preventDefault();const name=$('new-category-name').value.trim();
    if(!name){notify('请输入分类名称');$('new-category-name').focus();return}
    if(!native){notify('请在 Android 应用中管理分类');return}
    try{
     const result=JSON.parse(native.addCategory(name,type));
     if(!result.ok){notify(result.error||'添加失败');return}
     manualCategory=name;refresh();drawCategories();closeSheet();remember();
    }catch(_){notify('添加失败，请重试')}
   };
   $('category-batch-toggle').onclick=()=>{captureState();bulk=!bulk;selected.clear();render();$('category-batch-toggle').focus({preventScroll:true})};
   $('custom-category-list').querySelectorAll('[data-category-select]').forEach(input=>input.onchange=()=>{
    if(input.checked)selected.add(input.dataset.categorySelect);else selected.delete(input.dataset.categorySelect);updateSelection();
   });
   $('custom-category-list').querySelectorAll('[data-remove-category]').forEach(button=>button.onclick=()=>confirmRemoval([button.dataset.removeCategory]));
   if(!bulk)stopSorting=bindSorting($('custom-category-list'),saveOrder);
   $('category-select-all').onclick=()=>{
    const all=selected.size===options.length;selected.clear();if(!all)options.forEach(name=>selected.add(name));
    $('custom-category-list').querySelectorAll('[data-category-select]').forEach(input=>input.checked=selected.has(input.dataset.categorySelect));updateSelection();
   };
   $('category-delete-selected').onclick=()=>confirmRemoval(options.filter(name=>selected.has(name)));
   updateSelection();
  }
  function saveOrder(ordered,name){
   captureState();
   try{
    if(!native?.reorderCategories)throw Error('请在 Android 应用中调整分类顺序');
    const result=JSON.parse(native.reorderCategories(JSON.stringify(ordered),type));
    if(!result.ok)throw Error(result.error||'排序保存失败，请重试');
    customCategories[type]=ordered;refresh();drawCategories();
    sortStatus=`${name}已移到第 ${ordered.indexOf(name)+1} 项，顺序已保存`;render();remember();
   }catch(error){refresh();drawCategories();render();notify(error.message||'排序保存失败，请重试')}
   Array.from($('custom-category-list').querySelectorAll('[data-category-name]')).find(row=>row.dataset.categoryName===name)?.querySelector('.category-drag-handle').focus({preventScroll:true});
  }
  function updateSelection(){
   $('category-selection-count').textContent=`已选 ${selected.size} 个`;
   $('category-select-all').textContent=selected.size===names().length&&selected.size?'取消全选':'全选';
   $('category-delete-selected').textContent=`删除所选（${selected.size}）`;
   $('category-delete-selected').disabled=selected.size===0;
  }
  function confirmRemoval(chosen){
   if(!chosen.length)return;
   if(!native?.deleteCategories){notify('请在 Android 应用中管理分类');return}
   captureState();
   showSheet(`删除 ${chosen.length} 个${label}分类？`,`<p class="sheet-copy">所选分类将从分类列表移除，历史账单保留原分类。</p><ul class="category-delete-preview">${chosen.slice(0,5).map(name=>`<li>${escapeText(name)}</li>`).join('')}</ul>${chosen.length>5?`<p class="sheet-copy">以及另外 ${chosen.length-5} 个分类</p>`:''}<div class="sheet-actions"><button type="button" id="category-delete-cancel">取消</button><button type="button" class="danger" id="category-delete-confirm">确认删除</button></div>`);
   $('category-delete-cancel').onclick=()=>{render();(bulk?$('category-delete-selected'):$('category-batch-toggle')).focus({preventScroll:true})};
   $('category-delete-confirm').onclick=()=>{
    const button=$('category-delete-confirm');if(button.disabled)return;button.disabled=true;
    try{
     const result=JSON.parse(native.deleteCategories(JSON.stringify(chosen),type));
     if(!result.ok){notify(result.error||'删除失败，请重试');return}
     selected.clear();bulk=false;refresh();drawCategories();render();remember();
     notify(result.deleted?`已删除 ${result.deleted} 个分类`:'所选分类已不存在');
    }catch(_){notify('删除失败，请重试')}finally{if(button.isConnected)button.disabled=false}
   };
  }
  render();
 }

 // Pointer events work in Android WebView, where HTML drag-and-drop is unreliable.
 // Only the handle captures gestures; the name area keeps normal list scrolling.
 function bindSorting(list,save){
  let drag=null,frame=0;
  const rows=()=>Array.from(list.querySelectorAll('[data-category-name]'));
  const alive=()=>list.isConnected && $('sheet').open && !sheetClosing;
  function finish(cancelled){
   if(!drag)return;
   const state=drag;drag=null;cancelAnimationFrame(frame);frame=0;
   state.row.classList.remove('is-dragging');state.row.style.transform='';
   try{state.handle.releasePointerCapture(state.id)}catch(_){}
   window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);window.removeEventListener('pointercancel',cancel);
   window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',hidden);document.removeEventListener('keydown',escape,true);
   if(cancelled||!alive()){
    if(list.isConnected)state.original.forEach(row=>list.append(row));
    return;
   }
   const ordered=rows().map(row=>row.dataset.categoryName),original=state.original.map(row=>row.dataset.categoryName);
   if(ordered.some((name,index)=>name!==original[index]))save(ordered,state.row.dataset.categoryName);
  }
  function position(){
   if(!drag?.started)return;
   const {row,y,offset}=drag;row.style.transform='';
   const middle=y-offset+row.getBoundingClientRect().height/2;
   const next=rows().find(other=>other!==row && middle<other.getBoundingClientRect().top+other.getBoundingClientRect().height/2);
   if(row.nextElementSibling!==(next||null)){
    const top=list.scrollTop;list.insertBefore(row,next||null);list.scrollTop=top;
    try{drag.handle.setPointerCapture(drag.id)}catch(_){}
   }
   row.style.transform=`translateY(${y-offset-row.getBoundingClientRect().top}px)`;
  }
  function tick(){
   if(!drag)return;
   if(!alive()){finish(true);return}
   if(drag.started){
    const bounds=list.getBoundingClientRect(),edge=Math.min(48,bounds.height/3);
    const distance=drag.y<bounds.top+edge?drag.y-bounds.top-edge:drag.y>bounds.bottom-edge?drag.y-bounds.bottom+edge:0;
    if(distance){list.scrollTop+=Math.sign(distance)*Math.min(14,Math.max(2,Math.abs(distance)/4));position()}
   }
   frame=requestAnimationFrame(tick);
  }
  function move(event){
   if(!drag||event.pointerId!==drag.id)return;
   event.preventDefault();drag.y=event.clientY;
   if(!drag.started && Math.abs(drag.y-drag.startY)>=5){drag.started=true;drag.row.classList.add('is-dragging')}
   position();
  }
  function end(event){if(drag&&event.pointerId===drag.id)finish(false)}
  function cancel(){finish(true)}
  function hidden(){if(document.hidden)finish(true)}
  function escape(event){if(event.key==='Escape'&&drag){event.preventDefault();event.stopPropagation();finish(true)}}
  list.querySelectorAll('.category-drag-handle').forEach(handle=>{
   handle.onpointerdown=event=>{
    if(drag||handle.disabled||event.button!==0||!alive())return;
    event.preventDefault();handle.focus({preventScroll:true});
    const row=handle.closest('[data-category-name]');
    drag={id:event.pointerId,row,handle,original:rows(),offset:event.clientY-row.getBoundingClientRect().top,startY:event.clientY,y:event.clientY,started:false};
    try{handle.setPointerCapture(event.pointerId)}catch(_){}
    window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',end);window.addEventListener('pointercancel',cancel);
    window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',hidden);document.addEventListener('keydown',escape,true);
    frame=requestAnimationFrame(tick);
   };
   handle.onkeydown=event=>{
    if(drag||!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
    event.preventDefault();
    const ordered=rows().map(row=>row.dataset.categoryName),name=handle.closest('[data-category-name]').dataset.categoryName,index=ordered.indexOf(name);
    const next=event.key==='Home'?0:event.key==='End'?ordered.length-1:Math.max(0,Math.min(ordered.length-1,index+(event.key==='ArrowUp'?-1:1)));
    if(index!==next){ordered.splice(index,1);ordered.splice(next,0,name);save(ordered,name)}
   };
  });
  return ()=>{finish(true);list.querySelectorAll('.category-drag-handle').forEach(handle=>{handle.onpointerdown=null;handle.onkeydown=null})};
 }
 return {open};
})();
