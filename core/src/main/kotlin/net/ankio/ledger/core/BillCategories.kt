package net.ankio.ledger.core

/** Built-in choices shared by native bill editors and validation. */
object BillCategories {
    val expense = listOf("餐饮", "交通", "购物", "娱乐", "居住", "医疗", "教育", "服饰", "日用", "通讯", "人情", "其他")
    val income = listOf("工资", "奖金", "礼物", "退款", "理财收益", "报销入账", "兼职外快", "其他收入")

    fun names(direction: Direction): List<String> = if (direction == Direction.INCOME) income else expense
    fun common(direction: Direction): List<String> = if (direction == Direction.INCOME) income.take(6)
        else listOf("餐饮", "交通", "购物", "日用", "居住", "其他")
}
