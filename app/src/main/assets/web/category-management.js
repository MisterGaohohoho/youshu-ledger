/* Category picker management keeps historical bill categories intact. */
const CategoryManagement=(()=>{
 function open(type){
  const label=type==='income'?'收入':'支出',selected=new Set();
  let bulk=false,newName='',scrollTop=0;
  const names=()=>customCategories[type]||[];
  function captureState(){
   if($('new-category-name'))newName=$('new-category-name').value;
   if($('custom-category-list'))scrollTop=$('custom-category-list').scrollTop;
  }
  function render(){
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
    <div id="custom-category-list" class="category-manager-list" role="group" aria-label="自定义${label}分类">
     ${options.map(name=>bulk?`<label class="sheet-row category-manager-choice"><input type="checkbox" data-category-select="${escapeText(name)}" ${selected.has(name)?'checked':''}/><span>${escapeText(name)}</span></label>`:
      `<div class="sheet-row category-manager-row"><span>${escapeText(name)}</span><button type="button" data-remove-category="${escapeText(name)}" aria-label="删除分类 ${escapeText(name)}">删除</button></div>`).join('')||'<p class="category-manager-empty">暂无自定义分类，可在上方添加</p>'}
    </div>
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
   $('category-select-all').onclick=()=>{
    const all=selected.size===options.length;selected.clear();if(!all)options.forEach(name=>selected.add(name));
    $('custom-category-list').querySelectorAll('[data-category-select]').forEach(input=>input.checked=selected.has(input.dataset.categorySelect));updateSelection();
   };
   $('category-delete-selected').onclick=()=>confirmRemoval(options.filter(name=>selected.has(name)));
   updateSelection();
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
 return {open};
})();
