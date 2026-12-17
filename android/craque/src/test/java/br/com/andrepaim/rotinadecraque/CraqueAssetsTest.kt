package br.com.andrepaim.rotinadecraque

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CraqueAssetsTest {
    private val root = "https://appassets.androidplatform.net/craque/"

    @Test
    fun onlyTheEntryDocumentCanNavigate() {
        assertTrue(CraqueAssets.allowed("GET", "${root}index.html", true))
        assertFalse(CraqueAssets.allowed("GET", "${root}index.html", false))
        assertFalse(CraqueAssets.allowed("GET", "${root}index.html?other", true))
        assertFalse(CraqueAssets.allowed("POST", "${root}index.html", true))
        assertFalse(CraqueAssets.allowed("GET", "${root}assets/app.js", true))
    }

    @Test
    fun onlyLocalBuildAssetsCanLoad() {
        for (file in listOf("index-a_B1.js", "index-x6t.css", "nunito-latin-wght-normal-CDx_03.woff2")) {
            assertTrue(CraqueAssets.allowed("GET", "${root}assets/$file", false))
        }
        for (url in listOf(
            "http://appassets.androidplatform.net/craque/assets/app.js",
            "https://appassets.androidplatform.net.example.com/craque/assets/app.js",
            "file:///android_asset/craque/assets/app.js",
            "content://somewhere/craque/assets/app.js",
            "${root}assets/../../official/assets/app.js",
            "${root}assets/%2e%2e%2fapp.js",
            "${root}assets/app.html",
            "${root}assets/app.js.map",
        )) {
            assertFalse(url, CraqueAssets.allowed("GET", url, false))
        }
    }
}
