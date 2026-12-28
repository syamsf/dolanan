package dev.phonetennis.controller.ui

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class GuideTest {
    private val file = parseGuide(File("src/main/res/raw/guide.json").readText())

    @Test fun `has the picture of each setup step, and of each movement at the table`() {
        for (id in listOf("still", "grip", "forehand", "saw", "pump")) assertTrue(id, file.clips.getValue(id).frames.size > 10)
    }

    @Test fun `every moment can be drawn, also where a round begins again`() {
        for ((id, clip) in file.clips) for (i in 0..200) {
            val parts = clip.at(i / 100f)
            assertEquals(id, clip.frames[0].size, parts.size)
            for (p in parts) {
                assertTrue(id, p.all { it.isFinite() } && p[1].toInt() in 0..7)
                assertEquals(id, if (p[0] == 2f) 1 else 0, p.size % 2)
            }
        }
    }

    @Test fun `halfway between two frames is in the middle`() {
        val clip = GuideClip(1000, 0f, listOf(listOf(floatArrayOf(2f, 6f, 1f, 0f, 10f, 0f, 3f)), listOf(floatArrayOf(2f, 6f, 0f, 0f, 20f, 4f, 3f))))
        assertEquals(15f, clip.at(0.25f)[0][4], 1e-4f)
        assertEquals(0.5f, clip.at(0.25f)[0][2], 1e-4f)
    }
}
