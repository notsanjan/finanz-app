package de.jan.finanzapp

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.text.InputType
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.content.res.ResourcesCompat

/** Beim Platzieren (und über „Widget bearbeiten“): Kategorie und Plus-Knöpfe dieses Widgets wählen. */
class BudgetWidgetEinrichtung : Activity() {
    private var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setResult(RESULT_CANCELED)
        widgetId = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
            ?: AppWidgetManager.INVALID_APPWIDGET_ID
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return }
        aufbauen()
    }

    private fun dp(x: Int) = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, x.toFloat(), resources.displayMetrics).toInt()
    private fun schrift(id: Int) = try { ResourcesCompat.getFont(this, id) } catch (e: Exception) { null }

    private fun knopfHg(farbe: Int, rand: Int): GradientDrawable = GradientDrawable().apply {
        cornerRadius = dp(24).toFloat(); setColor(farbe); setStroke(dp(1), rand)
    }

    private var gewaehlt: String? = null
    private var schritte = mutableListOf<Int>()
    private var eigeneSchritte = false
    private val VORSCHLAEGE = listOf(1, 2, 5, 10, 20, 50, 100)

    private fun text(t: String, groesse: Float, farbe: String, font: Int, oben: Int = 0, unten: Int = 0) = TextView(this).apply {
        text = t; textSize = groesse; setTextColor(Color.parseColor(farbe)); typeface = schrift(font); setPadding(0, dp(oben), 0, dp(unten))
    }

    private fun aufbauen() {
        val daten = Speicher.lesen(this)
        val kats = if (daten != null) Logik.budgetKategorien(daten) else emptyList()
        if (gewaehlt == null) {
            gewaehlt = WidgetZustand.kategorie(this, widgetId)?.takeIf { id -> kats.any { it.optString("id") == id } }
            val eigen = WidgetZustand.eigeneSchritte(this, widgetId)
            eigeneSchritte = eigen != null
            schritte = (eigen ?: WidgetZustand.schritte(this, widgetId, kats.firstOrNull { it.optString("id") == gewaehlt })).toMutableList()
        }
        val liste = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(48), dp(20), dp(24))
        }
        liste.addView(text("Budget-Widget einrichten", 24f, "#EEF2F0", R.font.barlow_light))
        if (daten == null) {
            liste.addView(text("Bitte zuerst die App einmal öffnen und einrichten.", 15f, "#B7C1BE", R.font.barlow_regular, 8, 16))
            val oeffnen = Button(this).apply {
                text = "App öffnen"; isAllCaps = false; textSize = 16f
                setTextColor(Color.WHITE); background = knopfHg(Color.parseColor("#3A6B5C"), Color.parseColor("#3A6B5C"))
                stateListAnimator = null
                setOnClickListener { startActivity(Intent(this@BudgetWidgetEinrichtung, MainActivity::class.java)); finish() }
            }
            liste.addView(oeffnen, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52)))
            setContentView(ScrollView(this).apply { setBackgroundColor(Color.parseColor("#14181B")); addView(liste) })
            return
        }

        // 1) Kategorie
        liste.addView(text("1. Welche Kategorie?", 18f, "#EEF2F0", R.font.barlow_medium, 16, 8))
        for (k in kats) {
            val id = k.optString("id")
            val an = id == gewaehlt
            val b = Button(this).apply {
                text = (k.optString("emoji", "").takeIf { it.isNotBlank() && it != "null" }?.let { "$it  " } ?: "") + k.optString("name") + if (k.optDouble("budget", 0.0) > 0) "  ·  Budget " + Logik.euro(k.optDouble("budget")) else ""
                isAllCaps = false; textSize = 17f
                typeface = schrift(R.font.barlow_medium)
                setTextColor(Color.parseColor("#EEF2F0"))
                gravity = Gravity.CENTER_VERTICAL or Gravity.START
                setPadding(dp(18), 0, dp(18), 0)
                background = knopfHg(if (an) Color.parseColor("#2E7FD6C8") else Color.parseColor("#1D2327"), if (an) Color.parseColor("#7FD6C8") else Color.parseColor("#24FFFFFF"))
                backgroundTintList = null as ColorStateList?
                stateListAnimator = null
                contentDescription = k.optString("name") + if (an) ", gewählt" else ""
                setOnClickListener {
                    gewaehlt = id
                    if (!eigeneSchritte) schritte = WidgetZustand.schritte(this@BudgetWidgetEinrichtung, -1, k).toMutableList()
                    aufbauen()
                }
            }
            liste.addView(b, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(52)).apply { bottomMargin = dp(8) })
        }

        // 2) Plus-Knöpfe
        liste.addView(text("2. Welche Plus-Knöpfe?", 18f, "#EEF2F0", R.font.barlow_medium, 20, 4))
        liste.addView(text("Bis zu 4. Mehrmals tippen zählt zusammen: 2 × „+5“ = 10 €. Wie viele Knöpfe zu sehen sind, hängt von der Größe ab. Bei 1 × 1 gibt es keine Knöpfe, antippen öffnet das Eintragen.", 14f, "#B7C1BE", R.font.barlow_regular, 0, 10))
        fun neueReihe(): LinearLayout = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        var aktuelle = neueReihe()
        val alleWerte = (VORSCHLAEGE + schritte).distinct().sorted()
        for ((i, w) in alleWerte.withIndex()) {
            if (i > 0 && i % 4 == 0) { liste.addView(aktuelle, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)).apply { bottomMargin = dp(8) }); aktuelle = neueReihe() }
            val an = schritte.contains(w)
            val chip = Button(this).apply {
                text = "+$w"; isAllCaps = false; textSize = 16f
                typeface = schrift(R.font.barlow_semibold)
                setTextColor(Color.parseColor(if (an) "#14181B" else "#EEF2F0"))
                background = knopfHg(if (an) Color.parseColor("#7FD6C8") else Color.parseColor("#1D2327"), if (an) Color.parseColor("#7FD6C8") else Color.parseColor("#24FFFFFF"))
                backgroundTintList = null as ColorStateList?
                stateListAnimator = null
                contentDescription = "Plus $w Euro" + if (an) ", an" else ", aus"
                setOnClickListener {
                    if (an) schritte.remove(w) else if (schritte.size < 4) schritte.add(w)
                    else { schritte.removeAt(schritte.size - 1); schritte.add(w) }
                    schritte.sort(); eigeneSchritte = true; aufbauen()
                }
            }
            aktuelle.addView(chip, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f).apply { if (i % 4 != 0) leftMargin = dp(8) })
        }
        liste.addView(aktuelle, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)).apply { bottomMargin = dp(8) })

        // eigener Betrag
        val eigenReihe = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val feld = EditText(this).apply {
            hint = "Eigener Betrag, z. B. 3"; inputType = InputType.TYPE_CLASS_NUMBER
            setTextColor(Color.parseColor("#EEF2F0")); setHintTextColor(Color.parseColor("#7C8784")); textSize = 16f
            typeface = schrift(R.font.barlow_regular)
            background = knopfHg(Color.parseColor("#1D2327"), Color.parseColor("#24FFFFFF")); setPadding(dp(16), 0, dp(16), 0)
        }
        val dazu = Button(this).apply {
            text = "Dazu"; isAllCaps = false; textSize = 16f; setTextColor(Color.WHITE)
            background = knopfHg(Color.parseColor("#3A6B5C"), Color.parseColor("#3A6B5C")); stateListAnimator = null
            setOnClickListener {
                val w = feld.text.toString().trim().toIntOrNull()
                if (w != null && w in 1..999 && !schritte.contains(w)) {
                    if (schritte.size >= 4) schritte.removeAt(schritte.size - 1)
                    schritte.add(w); schritte.sort(); eigeneSchritte = true; aufbauen()
                }
            }
        }
        eigenReihe.addView(feld, LinearLayout.LayoutParams(0, dp(48), 1f))
        eigenReihe.addView(dazu, LinearLayout.LayoutParams(dp(88), dp(48)).apply { leftMargin = dp(8) })
        liste.addView(eigenReihe, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
        liste.addView(text(if (schritte.isEmpty()) "Kein Knopf gewählt – dann gilt + 5 und + 10." else "Im Widget: " + schritte.joinToString("  ") { "+$it" }, 15f, "#DFE6B0", R.font.barlow_regular, 10, 16))

        // Fertig
        val fertig = Button(this).apply {
            text = if (gewaehlt == null) "Erst eine Kategorie wählen" else "Fertig"
            isAllCaps = false; textSize = 17f; setTextColor(Color.WHITE)
            isEnabled = gewaehlt != null
            alpha = if (gewaehlt == null) 0.5f else 1f
            background = knopfHg(Color.parseColor("#3A6B5C"), Color.parseColor("#3A6B5C")); stateListAnimator = null
            setOnClickListener { fertig() }
        }
        liste.addView(fertig, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(56)))
        val y = aktuellerScroll?.scrollY ?: 0
        val scroll = ScrollView(this).apply { setBackgroundColor(Color.parseColor("#14181B")); addView(liste) }
        aktuellerScroll = scroll
        setContentView(scroll)
        scroll.post { scroll.scrollTo(0, y) }
    }
    private var aktuellerScroll: ScrollView? = null

    private fun fertig() {
        val katId = gewaehlt ?: return
        val vorher = WidgetZustand.kategorie(this, widgetId)
        WidgetZustand.setzeKategorie(this, widgetId, katId)
        WidgetZustand.setzeSchritte(this, widgetId, if (eigeneSchritte) schritte else null)
        if (vorher != katId) {
            WidgetZustand.setzeVorlaeufig(this, widgetId, 0)
            WidgetZustand.setzePhase(this, widgetId, "")
            WidgetZustand.setzeLetzte(this, widgetId, null)
        }
        Widgets.budgetZeichnen(this, AppWidgetManager.getInstance(this), widgetId)
        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
        finish()
    }
}
