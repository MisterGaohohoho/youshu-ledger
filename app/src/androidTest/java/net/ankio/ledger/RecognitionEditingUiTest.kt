package net.ankio.ledger

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.UiAutomation
import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.Settings
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowInsets
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.EditText
import android.widget.ScrollView
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import net.ankio.ledger.capture.RecognitionBanner
import net.ankio.ledger.capture.ScreenCaptureService
import net.ankio.ledger.capture.captureServiceComponent
import net.ankio.ledger.core.*
import net.ankio.ledger.data.LedgerAccount
import net.ankio.ledger.data.CustomCategory
import net.ankio.ledger.data.LedgerRecord
import net.ankio.ledger.ui.MainActivity
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.UUID

/** Exercise the real accessibility window, keyboard and store with synthetic bills only. */
@RunWith(AndroidJUnit4::class)
class RecognitionEditingUiTest {
    private val instrument get()=InstrumentationRegistry.getInstrumentation()
    private val app get()=ApplicationProvider.getApplicationContext<LedgerApp>()
    private fun await(timeout:Long=8_000,test:()->Boolean) {
        val until=SystemClock.elapsedRealtime()+timeout
        while(!test() && SystemClock.elapsedRealtime()<until)SystemClock.sleep(30)
        assertTrue("Timed out waiting for the recognition result",test())
    }
    private fun root(banner:RecognitionBanner)=RecognitionBanner::class.java.getDeclaredField("view").apply {isAccessible=true}.get(banner) as View
    private fun <T:View> control(banner:RecognitionBanner,tag:String):T=root(banner).findViewWithTag(tag)
    private fun editing(banner:RecognitionBanner)=banner.diagnostics().getString("editing").isNotEmpty()
    private fun keyboardBounds(automation:UiAutomation):Rect? {
        val windows=automation.windows
        return try {
            windows.firstOrNull {it.type==AccessibilityWindowInfo.TYPE_INPUT_METHOD}?.let {window ->Rect().also {window.getBoundsInScreen(it)}}
        } finally {windows.forEach {it.recycle()}}
    }
    private fun click(banner:RecognitionBanner,tag:String) {instrument.runOnMainSync {control<View>(banner,tag).performClick()}}
    private fun fill(banner:RecognitionBanner,value:String) {instrument.runOnMainSync {control<EditText>(banner,"result-editor-input").setText(value)}}
    private fun show(banner:RecognitionBanner,record:LedgerRecord) {
        instrument.runOnMainSync {banner.show("已记账 ¥12.34",recordId=record.id)}
        await {banner.diagnostics().getBoolean("attached") && root(banner).width>0 && root(banner).hasWindowFocus()}
    }
    private fun capture(automation:UiAutomation,name:String) {
        instrument.waitForIdleSync()
        SystemClock.sleep(200) // Wait for the compositor to present the latest edited state.
        val bitmap=requireNotNull(automation.takeScreenshot())
        val uri=requireNotNull(app.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME,name);put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,"${Environment.DIRECTORY_PICTURES}/recognition-editing-qa");put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try {
            app.contentResolver.openOutputStream(uri)!!.use {assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            app.contentResolver.update(uri,ContentValues().apply {put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        } finally {bitmap.recycle()}
    }
    private fun withResult(body:(RecognitionBanner,LedgerRecord,UiAutomation)->Unit) {
        assumeTrue(app.packageName=="net.ankio.ledger.qa")
        val automation=instrument.getUiAutomation(UiAutomation.FLAG_DONT_SUPPRESS_ACCESSIBILITY_SERVICES)
        val oldAutomationFlags=automation.serviceInfo.flags
        automation.serviceInfo=automation.serviceInfo.apply {flags=flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS}
        val resolver=app.contentResolver
        val oldServices=Settings.Secure.getString(resolver,"enabled_accessibility_services")
        val oldEnabled=Settings.Secure.getInt(resolver,"accessibility_enabled",0)
        val oldKeyboard=Settings.Secure.getString(resolver,"show_ime_with_hard_keyboard")
        val account=app.store.saveAccount(LedgerAccount(name="合成微信钱包",kind="wechat",amountCents=10000))
        val now=System.currentTimeMillis()
        val record=app.store.saveEdited(LedgerRecord(capture=Capture(Source.OCR,PaymentApps.WECHAT,"合成测试原文 ${UUID.randomUUID()}",now),
            bill=ParsedBill(1234,Direction.EXPENSE,"合成测试商户（较长识别名称）","餐饮",now,"SYNTHETIC-${UUID.randomUUID()}",true,"",true),state=RecordState.POSTED),account.uid,true)
        var banner:RecognitionBanner?=null
        automation.adoptShellPermissionIdentity("android.permission.WRITE_SECURE_SETTINGS")
        try {
            Settings.Secure.putString(resolver,"enabled_accessibility_services",captureServiceComponent(app).flattenToString())
            Settings.Secure.putInt(resolver,"accessibility_enabled",1)
            Settings.Secure.putInt(resolver,"show_ime_with_hard_keyboard",1)
            await {ScreenCaptureService.current!=null}
            ActivityScenario.launch(MainActivity::class.java).use {scenario ->
                val web=WebUiProbe(scenario);web.ready();web.run("go('settings')")
                instrument.runOnMainSync {banner=RecognitionBanner(ScreenCaptureService.current!!)}
                show(banner!!,record)
                try {body(banner!!,record,automation)} catch(error:Throwable) {runCatching {capture(automation,"editing-failure-${System.currentTimeMillis()}.png")};throw error}
                finally {instrument.runOnMainSync {banner?.removeNow()}}
            }
        } finally {
            instrument.runOnMainSync {banner?.removeNow()}
            Settings.Secure.putString(resolver,"enabled_accessibility_services",oldServices)
            Settings.Secure.putInt(resolver,"accessibility_enabled",oldEnabled)
            Settings.Secure.putString(resolver,"show_ime_with_hard_keyboard",oldKeyboard)
            automation.serviceInfo=automation.serviceInfo.apply {flags=oldAutomationFlags}
            automation.dropShellPermissionIdentity()
            app.store.delete(record.id);app.store.deleteAccount(account.id);app.changed()
        }
    }

    @Test fun inlineEditsSaveCancelPauseExpiryAndPreserveInputOnOutsideAndBack()=withResult {banner,record,automation ->
        val density=app.resources.displayMetrics.density
        instrument.runOnMainSync {
            val toggle=control<View>(banner,"result-reimbursement");val account=control<View>(banner,"result-account")
            assertEquals(toggle.top,account.top)
            for(view in listOf(toggle,account,control<View>(banner,"result-merchant"),control<View>(banner,"result-note")))assertTrue(view.height/density>=48)
        }
        capture(automation,"result-default.png")
        click(banner,"result-merchant");assertEquals(record.merchantName,control<EditText>(banner,"result-editor-input").text.toString())
        fill(banner,"   ");click(banner,"result-editor-save")
        assertTrue(editing(banner));assertEquals(View.VISIBLE,control<View>(banner,"result-editor-error").visibility)
        fill(banner,"合成菜场")
        capture(automation,"result-edit-name.png")
        click(banner,"result-editor-save")
        assertFalse(editing(banner));assertEquals("合成菜场",app.store.get(record.id)!!.merchantName)
        assertEquals(record.bill,app.store.get(record.id)!!.bill);assertEquals(record.capture,app.store.get(record.id)!!.capture)
        assertEquals("合成菜场",control<TextView>(banner,"result-merchant-name").text.toString())
        click(banner,"result-note");fill(banner,"晚餐买菜\n已核对")
        capture(automation,"result-edit-note.png")
        click(banner,"result-editor-save")
        assertEquals("晚餐买菜\n已核对",app.store.get(record.id)!!.note)
        click(banner,"result-note");fill(banner,"未保存草稿")
        instrument.runOnMainSync {
            val outside=MotionEvent.obtain(0,SystemClock.uptimeMillis(),MotionEvent.ACTION_OUTSIDE,-10f,-10f,0)
            try {root(banner).dispatchTouchEvent(outside)} finally {outside.recycle()}
            root(banner).dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP,KeyEvent.KEYCODE_BACK))
            assertEquals("未保存草稿",control<EditText>(banner,"result-editor-input").text.toString())
            assertEquals(Long.MAX_VALUE,RecognitionBanner::class.java.getDeclaredField("resultDeadline").apply {isAccessible=true}.getLong(banner))
            assertNull(RecognitionBanner::class.java.getDeclaredField("hide").apply {isAccessible=true}.get(banner))
        }
        SystemClock.sleep(5_250)
        assertTrue(banner.diagnostics().getBoolean("attached"));assertTrue(editing(banner))
        click(banner,"result-editor-cancel")
        assertEquals("晚餐买菜\n已核对",app.store.get(record.id)!!.note)
        click(banner,"result-note");fill(banner,"字".repeat(501))
        assertEquals(500,control<EditText>(banner,"result-editor-input").length())
        assertEquals("500 / 500",control<TextView>(banner,"result-note-count").text.toString())
        click(banner,"result-editor-save");assertEquals(500,app.store.get(record.id)!!.note.length)
        click(banner,"result-note");fill(banner,"");click(banner,"result-editor-save")
        assertEquals("",app.store.get(record.id)!!.note);assertEquals("添加备注",control<TextView>(banner,"result-note-value").text.toString())
        assertEquals(record.accountEffect,app.store.get(record.id)!!.accountEffect)
        click(banner,"result-reimbursement");assertTrue(app.store.get(record.id)!!.requiresReimbursement)
        click(banner,"result-account");assertTrue(banner.diagnostics().getBoolean("accountPanelOpen"))
        click(banner,"result-merchant");assertFalse(banner.diagnostics().getBoolean("accountPanelOpen"));assertTrue(editing(banner))
        click(banner,"result-editor-cancel")
        await(7_000) {!banner.diagnostics().getBoolean("attached")}
    }

    @Test fun quickCategoriesSearchSaveRetryAndRejectRetiredOrDeletedResults()=withResult {banner,record,automation ->
        val first=CustomCategory("合成伙食/一日三餐",Direction.EXPENSE)
        val second=CustomCategory("合成伙食/水果",Direction.EXPENSE)
        val income=CustomCategory("合成收入独有分类",Direction.INCOME)
        listOf(first,second,income).forEach {app.store.addCategory(it)}
        val order=app.store.customCategories().filter {it.direction==Direction.EXPENSE}.map {it.name}.filter {it!=first.name && it!=second.name}+listOf(second.name,first.name)
        app.store.reorderCategories(Direction.EXPENSE,order)
        val before=app.store.setRecordNote(record.id,record.uid,"保留已有备注",record.note)
        val balances=app.store.accounts()
        try {
            capture(automation,"result-quick-category-default.png")
            click(banner,"result-category-trigger")
            assertTrue(banner.diagnostics().getBoolean("categoryPanelOpen"))
            assertEquals(View.GONE,control<View>(banner,"result-quick-actions").visibility)
            assertEquals(View.GONE,control<View>(banner,"result-actions").visibility)
            assertNull(root(banner).findViewWithTag<View>("category-option:${income.name}"))
            instrument.runOnMainSync {control<EditText>(banner,"result-category-search").setText("合成伙食")}
            instrument.waitForIdleSync()
            assertTrue(control<View>(banner,"category-option:${second.name}").top<control<View>(banner,"category-option:${first.name}").top)
            assertEquals(Long.MAX_VALUE,RecognitionBanner::class.java.getDeclaredField("resultDeadline").apply {isAccessible=true}.getLong(banner))
            SystemClock.sleep(5_250)
            assertTrue(banner.diagnostics().getBoolean("attached"))
            instrument.runOnMainSync {control<EditText>(banner,"result-category-search").setText("没有这项分类")}
            assertNotNull(root(banner).findViewWithTag<View>("result-category-empty"))
            instrument.runOnMainSync {control<EditText>(banner,"result-category-search").setText("")}
            capture(automation,"result-quick-category-expanded.png")
            click(banner,"category-option:${first.name}")
            assertFalse(banner.diagnostics().getBoolean("categoryPanelOpen"))
            assertEquals(before.copy(bill=before.bill.copy(category=first.name)),app.store.get(record.id))
            assertEquals(balances,app.store.accounts())
            assertEquals("一日三餐",control<TextView>(banner,"result-category").text.toString())
            assertEquals("分类 · 合成伙食",control<TextView>(banner,"result-category-label").text.toString())
            assertEquals("保留已有备注",control<TextView>(banner,"result-note-value").text.toString())
            capture(automation,"result-quick-category-selected.png")
            click(banner,"result-category-trigger");click(banner,"result-category-back")
            assertEquals(first.name,app.store.get(record.id)!!.bill.category)
            click(banner,"result-category-trigger");app.store.deleteCategory(second)
            click(banner,"category-option:${second.name}")
            assertTrue(banner.diagnostics().getBoolean("categoryPanelOpen"))
            assertEquals(View.VISIBLE,control<View>(banner,"result-category-error").visibility)
            app.store.addCategory(second);click(banner,"category-option:${second.name}")
            assertEquals(second.name,app.store.get(record.id)!!.bill.category)
            click(banner,"result-category-trigger")
            val stale=control<View>(banner,"category-option:${first.name}")
            instrument.runOnMainSync {banner.show("正在识别…",loading=true);stale.performClick()}
            instrument.waitForIdleSync();assertEquals(second.name,app.store.get(record.id)!!.bill.category)
            show(banner,app.store.get(record.id)!!)
            instrument.runOnMainSync {stale.performClick()}
            assertEquals(second.name,app.store.get(record.id)!!.bill.category)
            click(banner,"result-category-trigger");assertTrue(app.store.softDelete(record.id))
            click(banner,"category-option:${first.name}")
            assertFalse(banner.diagnostics().getBoolean("attached"));assertNull(app.store.get(record.id))
            assertTrue(app.store.undoDelete(record.id));assertEquals(second.name,app.store.get(record.id)!!.bill.category)
        } finally {app.store.deleteCategories(listOf(first,second,income))}
    }

    @Test fun categorySearchKeepsChoicesReachableAboveTheKeyboard()=withResult {banner,record,automation ->
        val choices=(1..24).map {CustomCategory("合成搜索分类/第${it}项",Direction.EXPENSE)}
        choices.forEach {app.store.addCategory(it)}
        try {
            click(banner,"result-category-trigger")
            instrument.runOnMainSync {
                val search=control<EditText>(banner,"result-category-search")
                search.requestFocus();search.setText("合成搜索分类")
                app.getSystemService(android.view.inputmethod.InputMethodManager::class.java).showSoftInput(search,android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT)
            }
            await {root(banner).rootWindowInsets?.isVisible(WindowInsets.Type.ime())==true && keyboardBounds(automation)?.isEmpty==false}
            instrument.waitForIdleSync()
            instrument.runOnMainSync {
                control<ScrollView>(banner,"result-scroll").let {it.scrollTo(0,it.getChildAt(0).height)}
                control<ScrollView>(banner,"result-category-scroll").scrollTo(0,0)
                val outside=MotionEvent.obtain(0,SystemClock.uptimeMillis(),MotionEvent.ACTION_OUTSIDE,-10f,-10f,0)
                try {root(banner).dispatchTouchEvent(outside)} finally {outside.recycle()}
            }
            instrument.waitForIdleSync()
            val keyboard=requireNotNull(keyboardBounds(automation))
            val visible=Rect()
            instrument.runOnMainSync {
                val choice=control<View>(banner,"category-option:${choices.first().name}")
                val local=Rect();val location=IntArray(2)
                assertTrue("A category must remain tappable while searching",choice.getLocalVisibleRect(local))
                choice.getLocationOnScreen(location)
                visible.set(location[0]+local.left,location[1]+local.top,location[0]+local.right,location[1]+local.bottom)
                assertTrue("A complete touch target must be visible: $visible",visible.height()>=minOf(choice.height,(44*app.resources.displayMetrics.density).toInt()))
                assertTrue("The selection must stay above the keyboard",visible.bottom<=keyboard.top)
                for(tag in listOf("result-category-search","result-category-back")) {
                    val control=control<View>(banner,tag)
                    val bounds=Rect()
                    assertTrue("$tag must remain visible",control.getLocalVisibleRect(bounds))
                    assertEquals("$tag must not be clipped",control.height,bounds.height())
                }
                assertTrue(banner.diagnostics().getBoolean("categoryPanelOpen"))
            }
            capture(automation,"result-category-keyboard-${app.resources.configuration.fontScale}.png")
            val downTime=SystemClock.uptimeMillis()
            for(action in listOf(MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP)) {
                val touch=MotionEvent.obtain(downTime,SystemClock.uptimeMillis(),action,visible.exactCenterX(),visible.exactCenterY(),0).apply {source=android.view.InputDevice.SOURCE_TOUCHSCREEN}
                try {assertTrue(automation.injectInputEvent(touch,true))} finally {touch.recycle()}
            }
            await {!banner.diagnostics().getBoolean("categoryPanelOpen")}
            assertEquals(choices.first().name,app.store.get(record.id)!!.bill.category)
            assertEquals(View.VISIBLE,control<View>(banner,"result-amount").visibility)
            assertEquals(View.VISIBLE,control<View>(banner,"result-merchant").visibility)
        } finally {app.store.deleteCategories(choices)}
    }

    @Test fun retiredAndDeletedResultsCannotSaveStaleDrafts()=withResult {banner,record,_ ->
        click(banner,"result-note");fill(banner,"过时草稿")
        val oldSave=control<View>(banner,"result-editor-save")
        instrument.runOnMainSync {banner.show("正在识别…",loading=true);oldSave.performClick()}
        instrument.waitForIdleSync();assertEquals("",app.store.get(record.id)!!.note)
        show(banner,record)
        instrument.runOnMainSync {oldSave.performClick()}
        assertEquals("",app.store.get(record.id)!!.note)
        click(banner,"result-note");fill(banner,"删除后的草稿")
        app.store.delete(record.id);click(banner,"result-editor-save")
        assertNull(app.store.get(record.id));assertFalse(banner.diagnostics().getBoolean("attached"))
    }

    @Test fun keyboardKeepsSaveAndCancelReachable()=withResult {banner,_,automation ->
        if(app.resources.configuration.fontScale>=1.3f) {
            instrument.runOnMainSync {
                val toggle=control<View>(banner,"result-reimbursement");val account=control<View>(banner,"result-account")
                assertTrue("Large text must give each footer control its own row",toggle.bottom<=account.top)
            }
            capture(automation,"result-large-default.png")
        }
        click(banner,"result-note");fill(banner,"多行备注\n第二行\n第三行")
        await {control<EditText>(banner,"result-editor-input").hasFocus() && root(banner).rootWindowInsets?.isVisible(WindowInsets.Type.ime())==true && keyboardBounds(automation)?.isEmpty==false}
        instrument.runOnMainSync {
            val outside=MotionEvent.obtain(0,SystemClock.uptimeMillis(),MotionEvent.ACTION_OUTSIDE,-10f,-10f,0)
            try {root(banner).dispatchTouchEvent(outside)} finally {outside.recycle()}
        }
        SystemClock.sleep(300)
        assertTrue("An outside/IME touch must not interrupt typing",root(banner).rootWindowInsets.isVisible(WindowInsets.Type.ime()))
        val scroll=control<ScrollView>(banner,"result-scroll")
        instrument.runOnMainSync {scroll.scrollTo(0,scroll.getChildAt(0).height)}
        instrument.waitForIdleSync()
        val keyboard=requireNotNull(keyboardBounds(automation)) {"The input-method window must stay visible"}
        val positions=mutableListOf<Rect>()
        instrument.runOnMainSync {
            for(tag in listOf("result-editor-save","result-editor-cancel")) {
                val control=control<View>(banner,tag);val visible=Rect()
                assertTrue("$tag must be visible above the keyboard",control.getGlobalVisibleRect(visible))
                assertEquals("$tag must not be clipped",control.height,visible.height())
                assertEquals("$tag must not be clipped horizontally",control.width,visible.width())
                val location=IntArray(2);control.getLocationOnScreen(location)
                val bounds=Rect(location[0],location[1],location[0]+control.width,location[1]+control.height)
                assertTrue("$tag $bounds must be above the keyboard $keyboard",bounds.bottom<=keyboard.top)
                positions+=bounds
            }
            assertFalse(Rect.intersects(positions[0],positions[1]))
            // A top-aligned wrap-content overlay can report zero IME overlap while the keyboard is open.
            assertTrue("The keyboard must stay open during the geometry check",root(banner).rootWindowInsets.isVisible(WindowInsets.Type.ime()))
        }
        capture(automation,"result-note-keyboard-${app.resources.configuration.fontScale}.png")
        val cancel=positions[1];val downTime=SystemClock.uptimeMillis()
        for(action in listOf(MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP)) {
            val touch=MotionEvent.obtain(downTime,SystemClock.uptimeMillis(),action,cancel.exactCenterX(),cancel.exactCenterY(),0).apply {source=android.view.InputDevice.SOURCE_TOUCHSCREEN}
            try {assertTrue(automation.injectInputEvent(touch,true))} finally {touch.recycle()}
        }
        await {!editing(banner)}
    }
}
