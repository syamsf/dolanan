package dev.phonetennis.controller.protocol

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PadTest {
    private fun state(pad: String?): ToPhone.State? = decodeToPhone(
        """{"type":"state","screen":"match","slot":0,"team":0,"score":"3","prompt":null,"banner":null,"debug":false,"sword":"fight","how":["a","b"]${pad?.let { ""","pad":$it""" } ?: ""}}""",
    ) as ToPhone.State?

    @Test fun `a stick and buttons`() {
        assertEquals(
            TouchPad("stick", listOf(PadButton("shoot", listOf("Shoot", "Tembak"), hold = true, main = true), PadButton("card:2", listOf("Pass", "Oper")))),
            state("""{"drag":"stick","buttons":[{"id":"shoot","text":["Shoot","Tembak"],"hold":true,"main":true},{"id":"card:2","text":["Pass","Oper"]}]}""")!!.pad,
        )
        assertEquals(TouchPad("turn"), state("""{"drag":"turn"}""")!!.pad)
    }

    @Test fun `without one all is as before`() {
        assertNull(state(null)!!.pad)
        assertNull(state("null")!!.pad)
        for (none in listOf("{}", "7", "[]", "\"x\"", """{"drag":"wheel","buttons":{}}""")) assertTrue(none, state(none)!!.pad!!.isEmpty)
    }

    @Test fun `what this app cannot read is left out, and the rest stays`() {
        val bad = listOf(
            "3", "null", "{}", """{"id":"a"}""", """{"id":"a","text":"A"}""", """{"id":"a","text":["A"]}""", """{"id":"a","text":["A",1]}""", """{"id":"a","text":["A","B","C"]}""",
            """{"id":4,"text":["A","B"]}""", """{"id":"No Good","text":["A","B"]}""", """{"id":"","text":["A","B"]}""",
        )
        val good = """{"id":"ok","text":["A","B"],"hold":"yes","main":[],"glow":1}"""
        val pad = state("""{"drag":5,"more":true,"buttons":[${(bad + good).joinToString(",")}]}""")!!.pad!!
        assertEquals(TouchPad(null, listOf(PadButton("ok", listOf("A", "B")))), pad)
    }

    @Test fun `four at most, and none twice`() {
        val all = listOf("a", "b", "a", "c", "d", "e").joinToString(",") { """{"id":"$it","text":["x","y"]}""" }
        assertEquals(listOf("a", "b", "c", "d"), state("""{"buttons":[$all]}""")!!.pad!!.buttons.map { it.id })
    }

    @Test fun `what the thumb says, which streams like the turns of the phone`() {
        val m = PhoneMsg.Pad(1234.5, 0.5, -1.0)
        assertEquals("""{"type":"pad","t":1234.5,"x":0.5,"y":-1.0}""", encode(m))
        assertEquals(m, decodePhoneMsg(encode(m)))
        assertTrue(m.streams)
        for (what in listOf("pass", "shoot:down", "shoot:up", "card:2")) assertNotNull(what, decodePhoneMsg(encode(PhoneMsg.Choose(what))))
        assertNull(decodePhoneMsg(encode(PhoneMsg.Choose("shoot:side"))))
    }
}
