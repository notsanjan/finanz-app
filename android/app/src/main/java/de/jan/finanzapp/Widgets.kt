package de.jan.finanzapp

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.text.SpannableString
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min

// Geld-Farbe (v23): Ausgaben rot wie in der App (--minus #EF9A8F). Färbt nur den Betrag im Text.
private const val ROT = 0xFFEF9A8F.toInt()
private fun rotBetrag(text: String, betrag: String): CharSequence {
    val i = text.indexOf(betrag)
    if (i < 0) return text
    val sp = SpannableString(text)
    sp.setSpan(ForegroundColorSpan(ROT), i, i + betrag.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
    return sp
}

/** Zustand eines einzelnen Widgets (vorläufiger Betrag, letzte Buchung). Nicht Teil der gemeinsamen Daten. */
object WidgetZustand {
    private const val DATEI = "finanz_widget"
    private fun p(ctx: Context) = ctx.getSharedPreferences(DATEI, Context.MODE_PRIVATE)

    fun kategorie(ctx: Context, id: Int): String? = p(ctx).getString("kat_$id", null)
    fun setzeKategorie(ctx: Context, id: Int, kat: String) = p(ctx).edit().putString("kat_$id", kat).commit()
    fun vorlaeufig(ctx: Context, id: Int): Int = p(ctx).getInt("vorl_$id", 0)
    fun setzeVorlaeufig(ctx: Context, id: Int, w: Int) = p(ctx).edit().putInt("vorl_$id", w).commit()
    fun phase(ctx: Context, id: Int): String = p(ctx).getString("phase_$id", "") ?: ""
    fun setzePhase(ctx: Context, id: Int, w: String) = p(ctx).edit().putString("phase_$id", w).commit()
    fun letzte(ctx: Context, id: Int): String? = p(ctx).getString("letzte_$id", null)
    fun letzteZeit(ctx: Context, id: Int): Long = p(ctx).getLong("letzteZeit_$id", 0L)
    fun setzeLetzte(ctx: Context, id: Int, buchung: String?) {
        val e = p(ctx).edit()
        if (buchung == null) e.remove("letzte_$id").remove("letzteZeit_$id")
        else e.putString("letzte_$id", buchung).putLong("letzteZeit_$id", System.currentTimeMillis())
        e.commit()
    }
    /** v51: Plus-Beträge dieses Widgets (z. B. 5, 10, 20). Leer = aus der Kategorie bzw. 5 und 10. */
    fun eigeneSchritte(ctx: Context, id: Int): List<Int>? =
        p(ctx).getString("schr_$id", null)?.split(",")?.mapNotNull { it.trim().toIntOrNull() }?.filter { it > 0 }?.takeIf { it.isNotEmpty() }
    fun setzeSchritte(ctx: Context, id: Int, liste: List<Int>?) {
        val e = p(ctx).edit()
        if (liste == null || liste.isEmpty()) e.remove("schr_$id") else e.putString("schr_$id", liste.joinToString(","))
        e.commit()
    }
    fun schritte(ctx: Context, id: Int, kat: JSONObject?): List<Int> {
        eigeneSchritte(ctx, id)?.let { return it }
        val aus = mutableListOf<Int>()
        val arr = kat?.optJSONArray("schritte")
        if (arr != null) for (i in 0 until arr.length()) arr.optInt(i).takeIf { it > 0 }?.let { aus.add(it) }
        return aus.ifEmpty { listOf(5, 10) }
    }
    fun loeschen(ctx: Context, ids: IntArray) {
        val e = p(ctx).edit()
        for (id in ids) for (k in listOf("kat_", "vorl_", "phase_", "letzte_", "letzteZeit_", "schr_")) e.remove(k + id)
        e.commit()
    }
}

object Widgets {
    const val AKTION = "de.jan.finanzapp.WIDGET_AKTION"
    private const val ZULETZT_ZEIGEN_MS = 12L * 60 * 60 * 1000

    fun alleAktualisieren(ctx: Context) {
        val m = AppWidgetManager.getInstance(ctx)
        for (id in m.getAppWidgetIds(ComponentName(ctx, BudgetWidget::class.java))) budgetZeichnen(ctx, m, id)
        for (id in m.getAppWidgetIds(ComponentName(ctx, FixkostenWidget::class.java))) fixkostenZeichnen(ctx, m, id)
    }

    private fun appOeffnen(ctx: Context, nr: Int): PendingIntent {
        val i = Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return PendingIntent.getActivity(ctx, nr, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun einrichten(ctx: Context, widgetId: Int): PendingIntent {
        val i = Intent(ctx, BudgetWidgetEinrichtung::class.java)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
            .setData(Uri.parse("finanz://einrichten/$widgetId"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return PendingIntent.getActivity(ctx, 900000 + widgetId, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun aktion(ctx: Context, widgetId: Int, was: String, wert: String, nr: Int): PendingIntent {
        val i = Intent(ctx, BudgetWidget::class.java)
            .setAction(AKTION)
            .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
            .putExtra("was", was)
            .putExtra("wert", wert)
            .setData(Uri.parse("finanz://widget/$widgetId/$was/" + Uri.encode(wert) + "/$nr"))
        return PendingIntent.getBroadcast(ctx, widgetId * 100 + nr, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun symbol(name: String?): Int = when (name) {
        "wagen" -> R.drawable.ic_wagen
        "tanken" -> R.drawable.ic_tanken
        "freizeit" -> R.drawable.ic_freizeit
        else -> R.drawable.ic_sonstiges
    }

    // ---------- Budget-Widget ----------
    /** v51: welche Ansicht bei welcher Größe (dp) und wie viele Plus-Knöpfe höchstens.
     *  1 Reihe: 1 × 1 ohne Knöpfe, 1 × 2 bis 3 Knöpfe, 1 × 3 zwei, 1 × 4 drei; 2 Reihen: hoch/klein; ab 3 Reihen und 4 Spalten groß. */
    private data class Wahl(val art: String, val knoepfe: Int)
    private val BREITEN = floatArrayOf(40f, 100f, 200f, 280f)
    private val HOEHEN = floatArrayOf(40f, 76f, 120f, 230f)
    private fun wahl(w: Float, h: Float): Wahl = when {
        h < 76f -> when { w < 100f -> Wahl("mini", 0); w < 200f -> Wahl("schmalQuer", 1); w < 280f -> Wahl("zeile", 2); else -> Wahl("zeile", 3) }
        h < 120f -> when { w < 100f -> Wahl("mini", 0); w < 200f -> Wahl("schmal", 3); w < 280f -> Wahl("zeile", 2); else -> Wahl("zeile", 3) }
        h < 230f -> when { w < 100f -> Wahl("hoch", 2); w < 200f -> Wahl("klein", 2); w < 280f -> Wahl("klein", 3); else -> Wahl("klein", 4) }
        else -> when { w < 100f -> Wahl("hoch", 3); w < 200f -> Wahl("klein", 2); w < 280f -> Wahl("klein", 3); else -> Wahl("gross", 4) }
    }
    private fun ansichtFuer(ctx: Context, id: Int, wa: Wahl): RemoteViews = when (wa.art) {
        "klein" -> budgetAnsicht(ctx, id, true, wa.knoepfe)
        "gross" -> budgetAnsicht(ctx, id, false, wa.knoepfe)
        else -> budgetKurzAnsicht(ctx, id, wa.art, wa.knoepfe)
    }
    // v51: 16 Ansichten pro Widget – die Daten nur einmal lesen
    private var zwischenDaten: JSONObject? = null
    private var zwischenAktiv = false
    private fun datenLesen(ctx: Context): JSONObject? = if (zwischenAktiv) zwischenDaten else Speicher.lesen(ctx)
    // dasselbe Balken-Bild für alle Größen wiederverwenden (sonst 16 Bilder pro Widget – zu groß für die Übertragung)
    private val zwischenBalken = HashMap<String, Bitmap>()
    private fun balkenEinmal(schluessel: String, neu: () -> Bitmap): Bitmap =
        if (zwischenAktiv) zwischenBalken.getOrPut(schluessel, neu) else neu()
    fun budgetZeichnen(ctx: Context, m: AppWidgetManager, id: Int) {
        zwischenDaten = Speicher.lesen(ctx); zwischenAktiv = true; zwischenBalken.clear()
        try { budgetZeichnenIntern(ctx, m, id) } finally { zwischenAktiv = false; zwischenDaten = null; zwischenBalken.clear() }
    }
    private fun budgetZeichnenIntern(ctx: Context, m: AppWidgetManager, id: Int) {
        val ansicht: RemoteViews = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Raster 4 × 4 = 16 Größen (Höchstzahl). Jede größere Zelle „überdeckt“ die kleineren, damit Android immer die passende nimmt.
            val karte = LinkedHashMap<SizeF, RemoteViews>()
            for (h in HOEHEN) for (w in BREITEN) karte[SizeF(w, h)] = ansichtFuer(ctx, id, wahl(w, h))
            RemoteViews(karte)
        } else {
            val o: Bundle = m.getAppWidgetOptions(id)
            val breite = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
            val hoehe = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 250)
            ansichtFuer(ctx, id, wahl(breite.toFloat(), hoehe.toFloat()))
        }
        m.updateAppWidget(id, ansicht)
    }

    /** v47/v51: eine Reihe (1 × 2 bis 1 × 4), hoch und schmal (2 × 1) oder eine Kachel (1 × 1). */
    private fun budgetKurzAnsicht(ctx: Context, id: Int, art: String, knoepfe: Int): RemoteViews {
        val mini = art == "mini"; val quer = art == "schmalQuer"; val schmal = art == "schmal" || quer; val hoch = art == "hoch"
        val v = RemoteViews(ctx.packageName, when (art) { "mini" -> R.layout.widget_budget_mini; "hoch" -> R.layout.widget_budget_hoch; "schmal" -> R.layout.widget_budget_schmal; else -> R.layout.widget_budget_zeile })
        val daten = datenLesen(ctx)
        val kat = if (daten != null) Logik.kategorie(daten, WidgetZustand.kategorie(ctx, id)) else null
        if (daten == null || kat == null) {
            if (!mini) v.setTextViewText(R.id.name, "Finanzen")
            v.setTextViewText(R.id.rest, if (daten == null) "App öffnen" else "wählen")
            v.setImageViewBitmap(R.id.balken, balkenEinmal("leer") { balken(0.0, 0.0, 0.0) })
            if (!mini) for (b in intArrayOf(R.id.schritte, R.id.aktion, R.id.gebucht)) v.setViewVisibility(b, View.GONE)
            v.setOnClickPendingIntent(R.id.wurzel, if (daten == null) appOeffnen(ctx, 1) else einrichten(ctx, id))
            return v
        }
        val katId = kat.getString("id")
        val ym = Logik.aktuellePeriode(daten)
        val ausgegeben = Logik.ausgegebenIm(daten, ym, kat.getString("id"))
        val budget = kat.optDouble("budget", 0.0)
        val vorl = if (mini) 0 else WidgetZustand.vorlaeufig(ctx, id)
        val emoji = kat.optString("emoji", "").takeIf { it.isNotBlank() && it != "null" }
        if (emoji != null) {
            v.setViewVisibility(R.id.symbol, View.GONE); v.setViewVisibility(R.id.symbolEmoji, View.VISIBLE); v.setTextViewText(R.id.symbolEmoji, emoji)
        } else {
            v.setViewVisibility(R.id.symbol, View.VISIBLE); v.setViewVisibility(R.id.symbolEmoji, View.GONE); v.setImageViewResource(R.id.symbol, symbol(kat.optString("symbol")))
        }
        val alleUe = Logik.uebergang(daten, ym, mapOf(kat.getString("id") to vorl.toDouble()))
        val ue = alleUe[kat.getString("id")]
        val (restText, restFarbe) = restAnzeige(alleUe, katId, budget, ausgegeben + vorl, mini || schmal || hoch)
        v.setTextViewText(R.id.rest, restText)
        v.setTextColor(R.id.rest, restFarbe)
        v.setImageViewBitmap(R.id.balken, balkenEinmal("v$vorl") { balkenUe(ue, budget, ausgegeben, vorl.toDouble()) })
        val eintragen = PendingIntent.getActivity(ctx, 700000 + id, Kurzbefehle.eintragenIntent(ctx, kat.getString("id")), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        if (mini) {
            v.setContentDescription(R.id.wurzel, kat.optString("name") + ": " + restText + ". Antippen zum Eintragen.")
            v.setOnClickPendingIntent(R.id.wurzel, eintragen)
            return v
        }
        var phase = WidgetZustand.phase(ctx, id)
        val letzteId = WidgetZustand.letzte(ctx, id)
        val letzte = if (letzteId != null) Logik.buchungFinden(daten, letzteId) else null
        if (letzte == null && phase == "gebucht") phase = ""
        val hatVorl = vorl > 0
        val zeigeGebucht = phase == "gebucht" && letzte != null && !hatVorl
        val fremd = fremdText(ue)
        v.setTextViewText(R.id.name, when {
            hatVorl -> kat.optString("name") + " · dazu " + Logik.euro(vorl.toDouble())
            zeigeGebucht && letzte != null -> rotBetrag("− " + Logik.euro(letzte.optDouble("betrag")) + " gebucht", "− " + Logik.euro(letzte.optDouble("betrag")))
            fremd != null -> lilaTeil(kat.optString("name") + " · " + fremd, fremd)
            budget > 0 -> kat.optString("name") + " · Budget " + Logik.euro(budget)
            else -> kat.optString("name")
        })
        v.setContentDescription(R.id.betragbereich, kat.optString("name") + ": " + restText + (if (fremd != null) ", $fremd" else "") + ". Antippen zum Eintragen.")
        v.setOnClickPendingIntent(R.id.kopf, appOeffnen(ctx, 2))
        v.setOnClickPendingIntent(R.id.betragbereich, eintragen)
        val schritte = WidgetZustand.schritte(ctx, id, kat).take(max(1, knoepfe))
        val eng = schmal || (art == "zeile" && schritte.size >= 3)
        for ((i, kid) in intArrayOf(R.id.s1, R.id.s2, R.id.s3, R.id.s4).withIndex()) {
            if (i < schritte.size) {
                v.setViewVisibility(kid, View.VISIBLE)
                v.setTextViewText(kid, (if (eng) "+" else "+ ") + schritte[i])
                v.setContentDescription(kid, "${schritte[i]} Euro mehr")
                v.setOnClickPendingIntent(kid, aktion(ctx, id, "schritt", schritte[i].toString(), 10 + i))
            } else v.setViewVisibility(kid, View.GONE)
        }
        v.setViewVisibility(R.id.schritte, if (hatVorl || zeigeGebucht) View.GONE else View.VISIBLE)
        v.setViewVisibility(R.id.aktion, if (hatVorl) View.VISIBLE else View.GONE)
        v.setTextViewText(R.id.buchen, if (schmal || hoch) "✓ " + Logik.euro(vorl.toDouble()) else Logik.euro(vorl.toDouble()) + " buchen")
        v.setContentDescription(R.id.buchen, Logik.euro(vorl.toDouble()) + " buchen")
        v.setOnClickPendingIntent(R.id.abbrechen, aktion(ctx, id, "abbrechen", "", 20))
        v.setOnClickPendingIntent(R.id.buchen, aktion(ctx, id, "buchen", "", 21))
        v.setViewVisibility(R.id.gebucht, if (zeigeGebucht) View.VISIBLE else View.GONE)
        v.setOnClickPendingIntent(R.id.rueck1, aktion(ctx, id, "rueckgaengig", "", 30))
        v.setOnClickPendingIntent(R.id.fertig, aktion(ctx, id, "ueberspringen", "", 49))
        // v50: schmal quer (1 × 2, niedrig): Name weg, bei „buchen“/„Rückgängig“ auch das Symbol, damit die Knöpfe passen
        if (quer) {
            v.setViewVisibility(R.id.name, View.GONE)
            v.setViewVisibility(R.id.kopf, if (hatVorl || zeigeGebucht) View.GONE else View.VISIBLE)
            v.setTextViewText(R.id.rueck1, "↶")
            v.setContentDescription(R.id.rueck1, "Rückgängig")
        }
        // v51: schmal (1 × 2): oben Symbol + Rest, unten die Knöpfe; bei „buchen“ steht der neue Rest oben
        if (art == "schmal") v.setTextViewText(R.id.rueck1, "↶ Zurück")
        if (hoch) {
            v.setTextViewText(R.id.name, kat.optString("name"))
            v.setTextViewText(R.id.rueck1, "↶ Zurück")
        }
        return v
    }

    private fun budgetAnsicht(ctx: Context, id: Int, klein: Boolean, knoepfe: Int): RemoteViews {
        val v = RemoteViews(ctx.packageName, if (klein) R.layout.widget_budget_klein else R.layout.widget_budget)
        val daten = datenLesen(ctx)
        val katId = WidgetZustand.kategorie(ctx, id)
        val kat = if (daten != null) Logik.kategorie(daten, katId) else null
        val alleBereiche = intArrayOf(R.id.hinweis, R.id.schritte, R.id.aktion, R.id.gebucht, R.id.zuletzt)

        if (daten == null || kat == null) {
            v.setTextViewText(R.id.name, "Finanzen")
            v.setTextViewText(R.id.betrag, "–")
            v.setTextViewText(R.id.budget, "")
            v.setTextViewText(R.id.rest, "")
            v.setTextViewText(R.id.label, "")
            v.setViewVisibility(R.id.info, View.VISIBLE)
            v.setTextViewText(R.id.info, if (daten == null) "Bitte die App einmal öffnen." else "Antippen und Kategorie wählen.")
            for (b in alleBereiche) v.setViewVisibility(b, View.GONE)
            v.setImageViewBitmap(R.id.balken, balkenEinmal("leer") { balken(0.0, 0.0, 0.0) })
            v.setOnClickPendingIntent(R.id.wurzel, if (daten == null) appOeffnen(ctx, 1) else einrichten(ctx, id))
            return v
        }

        val ym = Logik.aktuellePeriode(daten)
        val ausgegeben = Logik.ausgegebenIm(daten, ym, kat.getString("id"))
        val budget = kat.optDouble("budget", 0.0)
        val vorl = WidgetZustand.vorlaeufig(ctx, id)
        var phase = WidgetZustand.phase(ctx, id)
        val letzteId = WidgetZustand.letzte(ctx, id)
        val letzte = if (letzteId != null) Logik.buchungFinden(daten, letzteId) else null
        if (letzte == null && phase == "gebucht") phase = ""

        val emoji = kat.optString("emoji", "").takeIf { it.isNotBlank() && it != "null" }
        if (emoji != null) {
            v.setViewVisibility(R.id.symbol, View.GONE)
            v.setViewVisibility(R.id.symbolEmoji, View.VISIBLE)
            v.setTextViewText(R.id.symbolEmoji, emoji)
        } else {
            v.setViewVisibility(R.id.symbol, View.VISIBLE)
            v.setViewVisibility(R.id.symbolEmoji, View.GONE)
            v.setImageViewResource(R.id.symbol, symbol(kat.optString("symbol")))
        }
        v.setTextViewText(R.id.name, kat.optString("name"))
        val budgetText = if (budget > 0) "Budget " + Logik.euro(budget) else "ohne Budget"
        v.setTextViewText(R.id.label, "AUSGEGEBEN IM " + Logik.MONATE_LANG[Logik.monatsNummer(ym) - 1].uppercase() + "  ✎")
        v.setTextViewText(R.id.betrag, if (ausgegeben + vorl > 0) "− " + Logik.euro(ausgegeben + vorl) else Logik.euro(0.0))
        v.setTextColor(R.id.betrag, if (ausgegeben + vorl > 0) ROT else 0xFFEEF2F0.toInt())
        val alleUe = Logik.uebergang(daten, ym, mapOf(kat.getString("id") to vorl.toDouble()))
        val ue = alleUe[kat.getString("id")]
        val (restText, restFarbe) = restAnzeige(alleUe, kat.getString("id"), budget, ausgegeben + vorl, false)
        val fremd = fremdText(ue)
        v.setTextViewText(R.id.budget, if (fremd != null) lilaTeil("$budgetText · $fremd", fremd) else budgetText)
        v.setTextViewText(R.id.rest, if (budget > 0 || (ue != null && ue.geliehen.isNotEmpty())) restText else "")
        v.setTextColor(R.id.rest, restFarbe)
        v.setImageViewBitmap(R.id.balken, balkenEinmal("v$vorl") { balkenUe(ue, budget, ausgegeben, vorl.toDouble()) })
        v.setOnClickPendingIntent(R.id.kopf, appOeffnen(ctx, 2))
        // v35: ‹ › wechseln die Kategorie dieses Widgets (Einstellung „Pfeile im Widget“, Standard aus)
        val pfeile = daten.optJSONObject("einstellungen")?.optBoolean("widgetPfeile", false) == true && Logik.budgetKategorien(daten).size > 1
        for (pid in intArrayOf(R.id.pfeilLinks, R.id.pfeilRechts)) v.setViewVisibility(pid, if (pfeile) View.VISIBLE else View.GONE)
        if (pfeile) {
            v.setOnClickPendingIntent(R.id.pfeilLinks, aktion(ctx, id, "pfeil", "-1", 20))
            v.setOnClickPendingIntent(R.id.pfeilRechts, aktion(ctx, id, "pfeil", "1", 21))
        }
        // Betrag antippen: genauen Betrag in der App eintippen (Kategorie ist schon gewählt)
        v.setOnClickPendingIntent(R.id.betragbereich, PendingIntent.getActivity(ctx, 700000 + id, Kurzbefehle.eintragenIntent(ctx, kat.getString("id")), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))

        // v51: Plus-Knöpfe aus den Einstellungen dieses Widgets (mehrmals tippen = zusammenzählen)
        val schritte = WidgetZustand.schritte(ctx, id, kat).take(max(1, knoepfe))
        val knopfIds = intArrayOf(R.id.s1, R.id.s2, R.id.s3, R.id.s4)
        for ((i, kid) in knopfIds.withIndex()) {
            if (i < schritte.size) {
                val w = schritte[i]
                v.setViewVisibility(kid, View.VISIBLE)
                v.setTextViewText(kid, (if (w > 0) "+ " else "− ") + kotlin.math.abs(w))
                v.setContentDescription(kid, (if (w > 0) "${w} Euro mehr" else "${-w} Euro weniger"))
                v.setOnClickPendingIntent(kid, aktion(ctx, id, "schritt", w.toString(), 10 + i))
            } else v.setViewVisibility(kid, View.GONE)
        }
        v.setViewVisibility(R.id.schritte, if (phase == "gebucht" && klein) View.GONE else View.VISIBLE)

        // vorläufiger Betrag: alter Stand bleibt sichtbar
        val hatVorl = vorl > 0
        v.setViewVisibility(R.id.aktion, if (hatVorl) View.VISIBLE else View.GONE)
        val vorherText = "vorher " + Logik.euro(ausgegeben) + " · dazu " + Logik.euro(vorl.toDouble())
        if (klein) {
            v.setViewVisibility(R.id.hinweis, View.GONE)
            v.setViewVisibility(R.id.info, View.VISIBLE)
            v.setTextViewText(R.id.info, when {
                hatVorl -> vorherText
                phase == "gebucht" && letzte != null -> Logik.euro(letzte.optDouble("betrag")).let { b -> rotBetrag("− $b gebucht. " + kat.optString("frage", "Wo?"), "− $b") }
                letzte != null && System.currentTimeMillis() - WidgetZustand.letzteZeit(ctx, id) < ZULETZT_ZEIGEN_MS -> Logik.euro(letzte.optDouble("betrag")).let { b -> rotBetrag("Zuletzt: − $b · " + (letzte.optString("ort").takeIf { it.isNotEmpty() && it != "null" } ?: "ohne Ort"), "− $b") }
                fremd != null -> lilaTeil(restText.toString() + " · " + fremd, fremd)
                budget > 0 -> restText.toString() + " · Budget " + Logik.euro(budget)
                else -> "ohne Budget"
            })
        } else {
            v.setViewVisibility(R.id.hinweis, if (hatVorl) View.VISIBLE else View.GONE)
            v.setTextViewText(R.id.hinweis, "$vorherText · noch nicht gebucht")
        }
        v.setOnClickPendingIntent(R.id.abbrechen, aktion(ctx, id, "abbrechen", "", 20))
        v.setTextViewText(R.id.buchen, Logik.euro(vorl.toDouble()) + " buchen")
        v.setOnClickPendingIntent(R.id.buchen, aktion(ctx, id, "buchen", "", 21))

        // nach dem Buchen: Ort/Kategorie antippen oder Rückgängig
        val zeigeGebucht = phase == "gebucht" && letzte != null && !hatVorl
        v.setViewVisibility(R.id.gebucht, if (zeigeGebucht) View.VISIBLE else View.GONE)
        if (zeigeGebucht && letzte != null) {
            v.setTextViewText(R.id.gebuchtText, if (klein) "" else Logik.euro(letzte.optDouble("betrag")).let { b -> rotBetrag("− $b gebucht. " + kat.optString("frage", "Wo?") + " (optional)", "− $b") })
            v.setViewVisibility(R.id.gebuchtText, if (klein) View.GONE else View.VISIBLE)
            v.setOnClickPendingIntent(R.id.rueck1, aktion(ctx, id, "rueckgaengig", "", 30))
            val chips = mutableListOf<String>()
            val ca = kat.optJSONArray("chips")
            if (ca != null) for (i in 0 until ca.length()) chips.add(ca.optString(i))
            val platz = if (klein) 3 else 4
            val chipIds = intArrayOf(R.id.c1, R.id.c2, R.id.c3, R.id.c4, R.id.c5)
            val belegt = chips.take(platz)
            for ((i, cid) in chipIds.withIndex()) {
                when {
                    i < belegt.size -> {
                        v.setViewVisibility(cid, View.VISIBLE); v.setTextViewText(cid, belegt[i])
                        v.setOnClickPendingIntent(cid, aktion(ctx, id, "chip", belegt[i], 40 + i))
                    }
                    i == belegt.size -> {
                        v.setViewVisibility(cid, View.VISIBLE); v.setTextViewText(cid, "Überspringen")
                        v.setOnClickPendingIntent(cid, aktion(ctx, id, "ueberspringen", "", 49))
                    }
                    klein && i == 4 -> v.setViewVisibility(cid, View.GONE)
                    else -> v.setViewVisibility(cid, View.INVISIBLE)
                }
            }
        }

        // danach: „Zuletzt …“ mit Rückgängig (bis zu 12 Stunden)
        val zeigeZuletzt = !zeigeGebucht && !hatVorl && letzte != null && !klein &&
            System.currentTimeMillis() - WidgetZustand.letzteZeit(ctx, id) < ZULETZT_ZEIGEN_MS
        v.setViewVisibility(R.id.zuletzt, if (zeigeZuletzt) View.VISIBLE else View.GONE)
        if (zeigeZuletzt && letzte != null) {
            val ort = letzte.optString("ort").takeIf { it.isNotEmpty() && it != "null" } ?: "ohne Ort"
            v.setTextViewText(R.id.zuletztText, Logik.euro(letzte.optDouble("betrag")).let { b -> rotBetrag("Zuletzt: − $b · $ort", "− $b") })
            v.setOnClickPendingIntent(R.id.rueck2, aktion(ctx, id, "rueckgaengig", "", 31))
        }
        return v
    }

    // v51: „10 € für Tabak“ – ein anderes Budget ist aufgebraucht und nutzt dieses mit (lila)
    fun fremdText(ue: Logik.UeInfo?): String? {
        if (ue == null || ue.fremd <= 0.004 || ue.fremdVon.isEmpty()) return null
        val namen = ue.fremdVon.map { it.first.optString("name") }.distinct()
        return Logik.euro(ue.fremd) + " für " + (if (namen.size == 1) namen[0] else namen.size.toString() + " andere")
    }
    private fun lilaTeil(text: String, teil: String): CharSequence {
        val i = text.lastIndexOf(teil)
        if (i < 0) return text
        val sp = SpannableString(text)
        sp.setSpan(ForegroundColorSpan(LILA), i, i + teil.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        return sp
    }

    // v48: Rest mit Budget-Übergang: „noch X“, „→ Sonstiges noch Y“ (lila), „X drüber“ (rot)
    private const val LILA = 0xFFC3A6E0.toInt()
    fun restAnzeige(alle: Map<String, Logik.UeInfo>, id: String, budget: Double, aus: Double, mini: Boolean): Pair<CharSequence, Int> {
        val ue = alle[id]
        if (ue == null) return Pair(if (budget > 0) "noch " + Logik.euro(max(0.0, budget - aus)) else "− " + Logik.euro(aus), 0xFFEEF2F0.toInt())
        if (ue.drueber + ue.verteilt > 0.004) return Pair(Logik.euro(ue.drueber + ue.verteilt) + (if (mini) " drüber" else " mehr als geplant"), ROT)
        if (ue.geliehen.isNotEmpty()) {
            val z = ue.geliehen.last().first
            val zRest = max(0.0, alle[z.optString("id")]?.cap ?: 0.0)
            return Pair(if (mini) "→ " + Logik.euro(zRest) else "→ " + z.optString("name") + " noch " + Logik.euro(zRest), LILA)
        }
        if (budget <= 0) return Pair("− " + Logik.euro(aus), if (aus > 0) ROT else 0xFFEEF2F0.toInt())
        return Pair((if (mini) "" else "noch ") + Logik.euro(max(0.0, ue.cap)), 0xFFEEF2F0.toInt())
    }
    /** v48: Balken mit Übergang: eigenes Budget (türkis), von anderen genutzt (lila, blass), aus dem Puffer (lila), drüber (rot); vorläufig gestreift. */
    fun balkenUe(ue: Logik.UeInfo?, budget: Double, ausgegeben: Double, vorl: Double): Bitmap {
        if (ue == null || (ue.geliehen.isEmpty() && ue.fremd <= 0.004 && ue.drueber <= 0.004 && ue.verteilt <= 0.004)) return balken(budget, ausgegeben, vorl)
        val b = 300; val h = 8
        val bmp = Bitmap.createBitmap(b, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val form = Path().apply { addRoundRect(RectF(0f, 0f, b.toFloat(), h.toFloat()), h / 2f, h / 2f, Path.Direction.CW) }
        c.clipPath(form)
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        p.color = 0x1AFFFFFF
        c.drawRect(0f, 0f, b.toFloat(), h.toFloat(), p)
        val geliehen = ue.geliehen.sumOf { it.second }
        val basis = max(1.0, max(ue.b, ue.eigen + ue.fremd + geliehen + ue.verteilt + ue.drueber))
        var x = 0f
        fun stueck(betrag: Double, farbe: Int) { if (betrag <= 0.004) return; val w = (betrag / basis * b).toFloat(); p.color = farbe; c.drawRect(x, 0f, x + w, h.toFloat(), p); x += w }
        stueck(ue.eigen, 0xFF7FD6C8.toInt())
        stueck(ue.fremd, 0x8CC3A6E0.toInt())
        stueck(geliehen, LILA)
        stueck(ue.verteilt, LILA)
        stueck(ue.drueber, ROT)
        if (vorl > 0) {
            val w = (min(vorl, basis) / basis * b).toFloat(); val ende = x; val start = (ende - w).coerceAtLeast(0f)
            c.save(); c.clipRect(start, 0f, ende, h.toFloat())
            p.color = 0x66FFFFFF; p.strokeWidth = 2.5f
            var sx = start - h
            while (sx < ende + h) { c.drawLine(sx, h.toFloat(), sx + h, 0f, p); sx += 5f }
            c.restore()
        }
        return bmp
    }

    /** Balken als Bild: ausgegeben (Akzent) + vorläufig (gestreift). */
    fun balken(budget: Double, ausgegeben: Double, vorl: Double): Bitmap {
        val b = 300; val h = 8
        val bmp = Bitmap.createBitmap(b, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        val form = Path().apply { addRoundRect(RectF(0f, 0f, b.toFloat(), h.toFloat()), h / 2f, h / 2f, Path.Direction.CW) }
        c.clipPath(form)
        val p = Paint(Paint.ANTI_ALIAS_FLAG)
        p.color = 0x1AFFFFFF
        c.drawRect(0f, 0f, b.toFloat(), h.toFloat(), p)
        val basis = if (budget > 0) budget else max(1.0, ausgegeben + vorl)
        val wA = (min(1.0, ausgegeben / basis) * b).toFloat()
        val wV = (min(1.0 - wA / b, vorl / basis) * b).toFloat().coerceAtLeast(0f)
        p.color = 0xFF7FD6C8.toInt()
        c.drawRect(0f, 0f, wA, h.toFloat(), p)
        if (wV > 0) {
            p.color = 0x73C9D27A
            c.drawRect(wA, 0f, wA + wV, h.toFloat(), p)
            c.save()
            c.clipRect(wA, 0f, wA + wV, h.toFloat())
            p.color = 0xFFC9D27A.toInt()
            p.strokeWidth = 2.5f
            var x = wA - h
            while (x < wA + wV + h) { c.drawLine(x, h.toFloat(), x + h, 0f, p); x += 5f }
            c.restore()
        }
        return bmp
    }

    fun behandle(ctx: Context, intent: Intent) {
        val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID) return
        val wert = intent.getStringExtra("wert") ?: ""
        when (intent.getStringExtra("was")) {
            "schritt" -> {
                Haptik.ohneAnsicht(ctx, "tick")
                val neu = max(0, WidgetZustand.vorlaeufig(ctx, id) + (wert.toIntOrNull() ?: 0))
                WidgetZustand.setzeVorlaeufig(ctx, id, neu)
                if (WidgetZustand.phase(ctx, id) == "gebucht") WidgetZustand.setzePhase(ctx, id, "")
            }
            "abbrechen" -> WidgetZustand.setzeVorlaeufig(ctx, id, 0)
            "buchen" -> {
                val betrag = WidgetZustand.vorlaeufig(ctx, id)
                val kat = WidgetZustand.kategorie(ctx, id)
                if (betrag > 0 && kat != null) {
                    val buchungId = "b-" + java.lang.Long.toString(System.currentTimeMillis(), 36) + "-" + (1000..9999).random()
                    val ok = Speicher.aendern(ctx) { d ->
                        val liste = d.optJSONArray("buchungen") ?: org.json.JSONArray().also { d.put("buchungen", it) }
                        liste.put(JSONObject().put("id", buchungId).put("zeit", Logik.jetztText()).put("kategorieId", kat)
                            .put("betrag", betrag).put("ort", JSONObject.NULL).put("quelle", "widget"))
                    }
                    if (ok != null) {
                        Haptik.ohneAnsicht(ctx, "bestaetigt")
                        WidgetZustand.setzeVorlaeufig(ctx, id, 0)
                        WidgetZustand.setzeLetzte(ctx, id, buchungId)
                        WidgetZustand.setzePhase(ctx, id, "gebucht")
                    }
                }
            }
            "chip" -> {
                Haptik.ohneAnsicht(ctx, "tick")
                val bId = WidgetZustand.letzte(ctx, id)
                if (bId != null) Speicher.aendern(ctx) { d -> Logik.buchungFinden(d, bId)?.put("ort", wert) }
                WidgetZustand.setzePhase(ctx, id, "")
            }
            "ueberspringen" -> WidgetZustand.setzePhase(ctx, id, "")
            "pfeil" -> {
                val d = Speicher.lesen(ctx)
                val liste = if (d != null) Logik.budgetKategorien(d) else emptyList()
                if (liste.size > 1) {
                    Haptik.ohneAnsicht(ctx, "tick")
                    val jetzt = liste.indexOfFirst { it.optString("id") == WidgetZustand.kategorie(ctx, id) }
                    val schritt = wert.toIntOrNull() ?: 1
                    val neu = ((if (jetzt < 0) 0 else jetzt) + schritt + liste.size) % liste.size
                    WidgetZustand.setzeKategorie(ctx, id, liste[neu].optString("id"))
                    // Halbfertiges der alten Kategorie verwerfen, sonst landet es in der neuen
                    WidgetZustand.setzeVorlaeufig(ctx, id, 0)
                    WidgetZustand.setzePhase(ctx, id, "")
                    WidgetZustand.setzeLetzte(ctx, id, null)
                }
            }
            "rueckgaengig" -> {
                Haptik.ohneAnsicht(ctx, "tick")
                val bId = WidgetZustand.letzte(ctx, id)
                if (bId != null) Speicher.aendern(ctx) { d -> Logik.buchungEntfernen(d, bId) }
                WidgetZustand.setzeLetzte(ctx, id, null)
                WidgetZustand.setzePhase(ctx, id, "")
            }
        }
        alleAktualisieren(ctx)
    }

    // ---------- Fixkosten-Widget ----------
    fun fixkostenZeichnen(ctx: Context, m: AppWidgetManager, id: Int) {
        val v = RemoteViews(ctx.packageName, R.layout.widget_fixkosten)
        v.setOnClickPendingIntent(R.id.wurzel, appOeffnen(ctx, 5))
        val daten = Speicher.lesen(ctx)
        val liste = if (daten != null) Logik.naechsteAbbuchungen(daten) else emptyList()
        if (daten == null || liste.isEmpty()) {
            v.setTextViewText(R.id.summe, "")
            v.setTextViewText(R.id.naechsteName, if (daten == null) "Bitte die App einmal öffnen." else "Noch keine Fixkosten eingetragen.")
            v.setTextViewText(R.id.naechsteWann, "")
            v.setViewVisibility(R.id.zeile2, View.GONE)
            m.updateAppWidget(id, v)
            return
        }
        v.setTextViewText(R.id.summe, Logik.euro(Math.rint(Logik.fixkostenProMonat(daten))).let { b -> rotBetrag("≈ − $b im Monat", "− $b") })
        val erstesDatum = liste[0].datum
        val gruppe = liste.filter { it.datum == erstesDatum }
        val namen = gruppe.take(2).joinToString(", ") { it.name } + if (gruppe.size > 2) " …" else ""
        v.setTextViewText(R.id.naechsteName, "Nächste: $namen")
        v.setTextViewText(R.id.naechsteWann, Logik.euro(gruppe.sumOf { it.betrag }).let { b -> rotBetrag(Logik.datumKurz(erstesDatum) + " · − " + b, "− $b") })
        val brocken = liste.firstOrNull { !it.monatlich && it.datum > erstesDatum }
        if (brocken != null) {
            v.setViewVisibility(R.id.zeile2, View.VISIBLE)
            v.setTextViewText(R.id.brockenName, "Großer Brocken: " + brocken.name)
            v.setTextViewText(R.id.brockenWann, Logik.euro(brocken.betrag).let { b -> rotBetrag(Logik.datumKurz(brocken.datum) + " · − " + b, "− $b") })
        } else v.setViewVisibility(R.id.zeile2, View.GONE)
        m.updateAppWidget(id, v)
    }
}

class BudgetWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, m: AppWidgetManager, ids: IntArray) {
        for (id in ids) Widgets.budgetZeichnen(ctx, m, id)
    }
    override fun onAppWidgetOptionsChanged(ctx: Context, m: AppWidgetManager, id: Int, neu: Bundle) {
        Widgets.budgetZeichnen(ctx, m, id)
    }
    override fun onDeleted(ctx: Context, ids: IntArray) = WidgetZustand.loeschen(ctx, ids)
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == Widgets.AKTION) { Widgets.behandle(ctx, intent); return }
        super.onReceive(ctx, intent)
    }
}

class FixkostenWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, m: AppWidgetManager, ids: IntArray) {
        for (id in ids) Widgets.fixkostenZeichnen(ctx, m, id)
    }
}
