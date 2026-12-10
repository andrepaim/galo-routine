package br.com.andrepaim.galoroutine

internal object ParentPin {
    const val MIN_LENGTH = 4
    const val MAX_LENGTH = 8

    fun isValid(value: String): Boolean =
        value.length in MIN_LENGTH..MAX_LENGTH && value.all { it in '0'..'9' }
}
