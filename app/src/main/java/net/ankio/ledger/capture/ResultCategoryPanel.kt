package net.ankio.ledger.capture

import android.content.Context
import android.text.Editable
import android.text.InputType
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.LinearLayout
import net.ankio.ledger.core.BillCategories
import net.ankio.ledger.core.Direction
import net.ankio.ledger.ui.MintScrollFrame

/** Search and selection stay in the saved result's existing accessibility window. */
internal class ResultCategoryPanel(private val context:Context) {
    private var host:LinearLayout?=null
    private var panel:LinearLayout?=null
    private var search:EditText?=null
    private var caption:View?=null
    private var summary:List<Pair<View,Int>> = emptyList()
    private var onClose:(()->Unit)?=null
    private var session=0
    val showing get()=panel!=null
    val keyboardVisible get()=showing && context.getSystemService(WindowManager::class.java)
        .currentWindowMetrics.windowInsets.isVisible(WindowInsets.Type.ime())

    fun show(direction:Direction,custom:List<String>,selected:String,card:LinearLayout,
             choose:(String)->String?,closed:()->Unit):Boolean {
        if(showing)return false
        val target=card.findViewWithTag<LinearLayout>("category-menu-host")?:return false
        val colors=ResultColors(context)
        val token=++session
        val choices=LinearLayout(context).apply {orientation=LinearLayout.VERTICAL}
        val list=MintScrollFrame(context).apply {
            viewport.tag="result-category-scroll"
            viewport.addView(choices,ViewGroup.LayoutParams(-1,-2))
        }
        val root=object:LinearLayout(context) {
            override fun onMeasure(widthMeasureSpec:Int,heightMeasureSpec:Int) {
                // A wrap-content overlay receives only its overlap with the keyboard. Use
                // full-display insets, just like the outer result scroll, to reserve space.
                list.layoutParams.height=colors.dp(246)
                super.onMeasure(widthMeasureSpec,heightMeasureSpec)
                val metrics=context.getSystemService(WindowManager::class.java).currentWindowMetrics
                val safe=metrics.windowInsets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                val ime=metrics.windowInsets.getInsets(WindowInsets.Type.ime()).bottom
                val available=metrics.bounds.height()-safe.top-maxOf(safe.bottom,ime)-colors.dp(40)
                val siblings=(0 until card.childCount).map {card.getChildAt(it)}.filter {it!==target && it.visibility!=View.GONE}
                    .sumOf {it.measuredHeight+((it.layoutParams as? ViewGroup.MarginLayoutParams)?.let {p->p.topMargin+p.bottomMargin}?:0)}
                val fixed=card.paddingTop+card.paddingBottom+siblings+measuredHeight-list.measuredHeight+
                    ((target.layoutParams as? ViewGroup.MarginLayoutParams)?.let {it.topMargin+it.bottomMargin}?:0)
                // Reserve the section label and a complete first option, including
                // scaled text and margins. A 48dp viewport only fits the label.
                val firstChoice=(0 until minOf(2,choices.childCount)).sumOf {index->
                    val child=choices.getChildAt(index)
                    child.measuredHeight+((child.layoutParams as? ViewGroup.MarginLayoutParams)?.let {it.topMargin+it.bottomMargin}?:0)
                }
                val minimum=firstChoice.coerceIn(colors.dp(48),colors.dp(246))
                val maximum=(available-fixed).coerceIn(minimum,colors.dp(246))
                val height=choices.measuredHeight.coerceAtLeast(colors.dp(48)).coerceAtMost(maximum)
                if(list.layoutParams.height!=height) {
                    list.layoutParams.height=height
                    super.onMeasure(widthMeasureSpec,heightMeasureSpec)
                }
            }
        }.apply {orientation=LinearLayout.VERTICAL;isFocusableInTouchMode=true;tag="result-category-panel"}
        root.addView(View(context).apply {setBackgroundColor(colors.line)},LinearLayout.LayoutParams(-1,colors.dp(1)))
        val heading=LinearLayout(context).apply {gravity=Gravity.CENTER_VERTICAL}
        heading.addView(colors.text(if(direction==Direction.INCOME)"选择收入分类" else "选择支出分类",15,true),LinearLayout.LayoutParams(0,-2,1f))
        heading.addView(colors.action("返回").apply {
            tag="result-category-back";textSize=13f;setTextColor(colors.accentInk)
            setOnClickListener {if(session==token && panel===root)close()}
        },LinearLayout.LayoutParams(-2,-2))
        root.addView(heading,LinearLayout.LayoutParams(-1,-2))
        val input=EditText(context).apply {
            tag="result-category-search";textSize=14f;setTextColor(colors.ink);setHintTextColor(colors.secondary)
            hint="搜索系统或自定义分类";contentDescription="搜索分类"
            inputType=InputType.TYPE_CLASS_TEXT;setSingleLine(true)
            imeOptions=EditorInfo.IME_ACTION_SEARCH or EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_FULLSCREEN
            minimumHeight=colors.dp(48);setPadding(colors.dp(10),colors.dp(6),colors.dp(10),colors.dp(6))
            background=colors.background(colors.field,12);compoundDrawablePadding=colors.dp(8)
            setCompoundDrawables(colors.symbol("search").apply {setBounds(0,0,colors.dp(18),colors.dp(18))},null,null,null)
            setOnEditorActionListener {_,action,_->if(action==EditorInfo.IME_ACTION_SEARCH){hideKeyboard();true}else false}
        }
        root.addView(input,LinearLayout.LayoutParams(-1,-2).apply {bottomMargin=colors.dp(8)})
        val error=colors.text("",13).apply {
            tag="result-category-error";setTextColor(colors.error);visibility=View.GONE
            accessibilityLiveRegion=View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        root.addView(error,LinearLayout.LayoutParams(-1,-2).apply {bottomMargin=colors.dp(4)})
        root.addView(list,LinearLayout.LayoutParams(-1,colors.dp(246)))
        val hint=colors.text("点选即保存到当前账单",11).apply {setTextColor(colors.secondary);gravity=Gravity.CENTER}
        root.addView(hint,
            LinearLayout.LayoutParams(-1,-2).apply {topMargin=colors.dp(8)})

        val system=BillCategories.names(direction)
        val common=BillCategories.common(direction)
        val own=custom.distinct().filter {it !in system}
        val columns=if(context.resources.configuration.fontScale>=1.3f || context.resources.configuration.screenWidthDp<=320)2 else 3
        fun option(name:String,wide:Boolean):View {
            val chosen=name==selected
            val row=LinearLayout(context).apply {
                gravity=(if(wide)Gravity.START else Gravity.CENTER) or Gravity.CENTER_VERTICAL
                minimumHeight=colors.dp(48);setPadding(colors.dp(8),colors.dp(6),colors.dp(8),colors.dp(6))
                isClickable=true;isFocusable=true;isSelected=chosen;tag="category-option:$name"
                background=colors.ripple(colors.background(if(chosen)colors.accentSurface else colors.field,12))
                contentDescription=name+if(chosen)"，当前分类" else "，选择分类"
                setOnClickListener {
                    if(session!=token || panel!==root)return@setOnClickListener
                    val problem=choose(name)
                    if(session!=token || panel!==root)return@setOnClickListener
                    if(problem==null)close() else {
                        error.text=problem;error.visibility=View.VISIBLE
                        announceForAccessibility(problem)
                    }
                }
            }
            if(wide || chosen)row.addView(View(context).apply {
                background=colors.symbol(if(chosen)"check" else "tag",if(chosen)colors.accentInk else colors.secondary)
                importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
            },LinearLayout.LayoutParams(colors.dp(16),colors.dp(16)).apply {rightMargin=colors.dp(6)})
            row.addView(colors.text(name,13).apply {
                setTextColor(if(chosen)colors.accentInk else colors.ink)
                importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
                if(!wide)gravity=Gravity.CENTER
            },LinearLayout.LayoutParams(if(wide)0 else -2,-2,if(wide)1f else 0f))
            return row
        }
        fun render(query:String) {
            choices.removeAllViews();error.visibility=View.GONE
            fun group(label:String,values:List<String>,wide:Boolean=false) {
                val filtered=values.filter {it.contains(query.trim(),ignoreCase=true)}
                if(filtered.isEmpty())return
                choices.addView(colors.text(label,11).apply {setTextColor(colors.secondary)},
                    LinearLayout.LayoutParams(-1,-2).apply {topMargin=if(choices.childCount==0)0 else colors.dp(8);bottomMargin=colors.dp(6)})
                if(wide)filtered.forEach {name->choices.addView(option(name,true),LinearLayout.LayoutParams(-1,-2).apply {bottomMargin=colors.dp(4)})}
                else filtered.chunked(columns).forEach {names->
                    val line=LinearLayout(context)
                    repeat(columns) {index->
                        line.addView(names.getOrNull(index)?.let {option(it,false)}?:View(context),LinearLayout.LayoutParams(0,-2,1f).apply {if(index<columns-1)rightMargin=colors.dp(6)})
                    }
                    choices.addView(line,LinearLayout.LayoutParams(-1,-2).apply {bottomMargin=colors.dp(6)})
                }
            }
            if(selected !in system && selected !in own)group("当前分类",listOf(selected),true)
            group("常用分类",common);group("自定义分类",own,true);group("更多系统分类",system-common.toSet())
            if(choices.childCount==0)choices.addView(colors.text("没有找到匹配分类，换个关键词试试",13).apply {
                tag="result-category-empty";setTextColor(colors.secondary);gravity=Gravity.CENTER
                setPadding(colors.dp(8),colors.dp(16),colors.dp(8),colors.dp(16))
            },LinearLayout.LayoutParams(-1,-2))
            list.viewport.scrollTo(0,0);root.requestLayout()
        }
        input.addTextChangedListener(object:TextWatcher {
            override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){}
            override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){}
            override fun afterTextChanged(value:Editable?){if(session==token && panel===root)render(value?.toString().orEmpty())}
        })
        host=target;panel=root;search=input;caption=hint;onClose=closed
        summary=listOf("result-amount","result-merchant").mapNotNull {tag->card.findViewWithTag<View>(tag)?.let {it to it.visibility}}
        target.addView(root,LinearLayout.LayoutParams(-1,-2));target.visibility=View.VISIBLE
        onKeyboardVisibilityChanged(keyboardVisible)
        render("");root.requestFocus()
        return true
    }

    fun onKeyboardVisibilityChanged(visible:Boolean) {
        if(!showing)return
        // Searching takes priority over the bill summary on a short viewport.
        summary.forEach {(view,previous)->view.visibility=if(visible)View.GONE else previous}
        caption?.visibility=if(visible)View.GONE else View.VISIBLE
    }

    fun hideKeyboard() {
        search?.let {context.getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(it.windowToken,0);it.clearFocus()}
        panel?.requestFocus()
    }

    fun close(notify:Boolean=true) {
        ++session
        val callback=onClose;onClose=null
        onKeyboardVisibilityChanged(false);summary=emptyList();caption=null
        hideKeyboard();search=null;panel=null
        host?.apply {removeAllViews();visibility=View.GONE};host=null
        if(notify)callback?.invoke()
    }
}
