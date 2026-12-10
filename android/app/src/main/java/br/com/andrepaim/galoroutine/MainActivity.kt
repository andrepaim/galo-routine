package br.com.andrepaim.galoroutine

import android.animation.ValueAnimator
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.appcompat.app.AppCompatActivity
import android.os.Bundle
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.WindowInsets
import android.view.accessibility.AccessibilityManager
import android.view.animation.DecelerateInterpolator
import android.view.WindowInsetsController
import android.view.inputmethod.InputMethodManager
import android.content.Intent
import android.net.Uri
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.text.Normalizer
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {
    private val worker = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
    private val activities = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private lateinit var program: ProntoProgram
    private lateinit var views: RoutineViews
    private lateinit var repository: RoutineRepository
    private lateinit var cards: ProntoCards
    private val events = RoutineEvents()

    private var device: DeviceSession? = null
    private var parentToken: String? = null
    private var screen = ""
    private var today: JSONObject? = null
    private var offline = false
    private var banner: String? = null
    private var headline: JSONObject? = null
    private var headlineLoading = false
    private var visiblyActive = false
    private var foregroundGeneration = 0
    private var initialized = false
    private var busy = false
    private var refreshing = false
    private var celebration: Job? = null
    private var celebrationDeadline = 0L
    private var goalPlayback: GoalPlayback? = null
    private var goalHapticPending = false
    private var goalCard: View? = null
    private var liveConnection: Job? = null
    private var offlineRetry: Job? = null
    private var midnight: Job? = null
    private var grantExpiry: Job? = null
    private var refreshRequested = false

    private var review: JSONObject? = null
    private var rewards: JSONObject? = null
    private var managedTasks: List<JSONObject>? = null
    private var managedRewards: List<JSONObject>? = null
    private var suggestions: List<JSONObject> = emptyList()
    private var periods: List<JSONObject>? = null
    private var familySettings: JSONObject? = null
    private var periodZone: ZoneId? = null
    private var celebratingTask: JSONObject? = null
    private var activeDialog: AlertDialog? = null
    private var proofSelection: ProofSelection? = null
    private var selectedProofUri: Uri? = null
    private val pickProofPhoto = registerForActivityResult(PickVisualMedia()) { uri ->
        selectedProofUri = uri
        if (uri == null) proofSelection = null else openSelectedProof()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        proofSelection = savedInstanceState?.getBundle(PROOF_SELECTION_STATE)?.let(ProofSelection::restore)
        program = assets.open("galo.json").bufferedReader().use { ProntoProgram(it.readText()) }
        views = RoutineViews(this)
        cards = ProntoCards(this)
        views.root.setOnApplyWindowInsetsListener { view, insets ->
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                val keyboard = insets.getInsets(WindowInsets.Type.ime())
                view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, keyboard.bottom))
            }
            insets
        }
        setContentView(views.root)
        if (android.os.Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!initialized || (screen == "pair" && device == null) || !navigate("back")) finish()
            }
        })
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false)
        window.decorView.windowInsetsController?.setSystemBarsAppearance(
            0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
                WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        )
        repository = RoutineRepository(DeviceStore(applicationContext))
        screen = program.initial
        views.loading("Carregando…")
        runIo({ repository.session()?.let { it to repository.recoverToday() } }) { saved ->
            device = saved?.first
            saved?.second?.let(::applyToday)
            if (device == null) screen = program.next(screen, "pair") ?: error("Missing pairing route")
            SavedChildScreen.restore(savedInstanceState?.getString(CHILD_SCREEN_STATE), device)?.let { savedScreen ->
                screen = savedScreen.screen
                headline = savedScreen.headline
                celebratingTask = savedScreen.task
                celebrationDeadline = savedScreen.celebrationDeadline
                offline = savedScreen.offline
            }
            initialized = true
            render()
            openSelectedProof()
            refresh()
            startLiveConnection()
            if (screen == "celebration") startCelebration()
            if (screen == "news") markHeadlineSeen()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        proofSelection?.let { outState.putBundle(PROOF_SELECTION_STATE, it.save()) }
        SavedChildScreen.encode(screen, device, headline, celebratingTask, celebrationDeadline, offline)?.let {
            outState.putString(CHILD_SCREEN_STATE, it)
        }
    }

    override fun onStart() {
        super.onStart()
        foregroundGeneration += 1
        visiblyActive = true
        if (initialized) {
            openSelectedProof()
            refresh()
            startLiveConnection()
            if (screen == "celebration") startCelebration()
            if (screen == "news") markHeadlineSeen()
        }
    }

    override fun onStop() {
        visiblyActive = false
        endGoalMotion()
        celebration?.cancel()
        liveConnection?.cancel()
        offlineRetry?.cancel()
        midnight?.cancel()
        activeDialog?.dismiss()
        if (parentToken != null || screen == "pin") {
            lockParent()
            navigate("go_to_today")
        }
        super.onStop()
    }

    override fun onDestroy() {
        activities.cancel()
        worker.close()
        cards.destroy()
        events.close()
        super.onDestroy()
    }

    private fun navigate(event: String, reload: Boolean = true): Boolean {
        val target = program.next(screen, event) ?: return false
        if (target == "today" && parentToken != null) lockParent()
        if (event == "replay" && celebratingTask == null) return false
        val previous = screen
        if (event == "replay") celebratingTask?.put("replay", true)
        if (target != "celebration" && !(target == "news" && previous == "celebration")) celebratingTask = null
        screen = target
        banner = null
        if (target == "news" && previous != "celebration") headlineLoading = true
        endGoalMotion()
        goalPlayback = if (target == "celebration" && ValueAnimator.areAnimatorsEnabled()) GoalPlayback() else null
        goalHapticPending = event == "complete" && target == "celebration"
        if (target == "celebration") celebrationDeadline = SystemClock.elapsedRealtime() + celebrationTimeout()
        render(enteringCelebration = target == "celebration")
        when (target) {
            "celebration" -> startCelebration()
            "news" -> {
                if (previous == "celebration") markHeadlineSeen()
                else pickHeadline()
            }
            else -> if (reload) refresh()
        }
        return true
    }

    private fun celebrationTimeout(): Long {
        val accessibility = getSystemService(AccessibilityManager::class.java)
        return accessibility.getRecommendedTimeoutMillis(
            program.celebrationDelayMs.toInt(),
            AccessibilityManager.FLAG_CONTENT_TEXT or AccessibilityManager.FLAG_CONTENT_CONTROLS
        ).toLong()
    }

    private fun startCelebration() {
        if (!visiblyActive) return
        celebration?.cancel()
        celebration = activities.launch {
            val remaining = celebrationDeadline - SystemClock.elapsedRealtime()
            delay(remaining.coerceIn(0L, celebrationTimeout()))
            if (visiblyActive && screen == "celebration") navigate("advance")
        }
    }

    private fun applyToday(result: TodayResult) {
        val zoneChanged = today?.text("timeZone") != result.data?.text("timeZone")
        today = result.data
        offline = result.offline
        if (result.message != null) banner = result.message
        if (zoneChanged) midnight?.cancel()
        scheduleOfflineRetry()
        scheduleMidnight()
    }

    private fun startLiveConnection() {
        val session = device ?: return
        if (!visiblyActive) return
        liveConnection?.cancel()
        liveConnection = activities.launch {
            var backoffMs = 1_000L
            while (isActive && device === session) {
                events.listen(session).collect { event ->
                    if (device !== session) return@collect
                    when (event) {
                        RoutineEvent.Connected -> {
                            backoffMs = 1_000L
                            refresh(quiet = true)
                        }
                        RoutineEvent.Invalidated -> refresh(quiet = true)
                        RoutineEvent.Unauthorized -> pairAgain()
                    }
                }
                if (device === session) {
                    delay(backoffMs)
                    backoffMs = (backoffMs * 2).coerceAtMost(30_000L)
                    if (screen == "today") refresh(quiet = true)
                }
            }
        }
        scheduleOfflineRetry()
        scheduleMidnight()
    }

    private fun scheduleMidnight() {
        if (!visiblyActive || midnight?.isActive == true) return
        midnight = activities.launch {
            val zone = familyZone(today)
            val now = ZonedDateTime.now(zone)
            val boundary = now.toLocalDate().plusDays(1).atStartOfDay(zone)
            delay(Duration.between(now, boundary).toMillis().coerceAtLeast(1) + 200)
            midnight = null
            if (screen == "today") refresh()
            else scheduleMidnight()
        }
    }

    private fun scheduleOfflineRetry() {
        if (!visiblyActive || !offline || offlineRetry?.isActive == true) return
        offlineRetry = activities.launch {
            delay(8_000)
            offlineRetry = null
            if (screen == "today") refresh(quiet = true)
        }
    }

    private fun refresh(quiet: Boolean = false) {
        val session = device ?: return
        if (!visiblyActive || screen in setOf("pin", "pair", "celebration", "news")) return
        if (refreshing || busy) {
            refreshRequested = true
            return
        }
        val activeScreen = screen
        val grant = parentToken
        refreshing = true
        runIo({
            val api = GaloApi(session.origin)
            when (activeScreen) {
                "review" -> if (grant != null) {
                    api.objectAt("/parent/queue", session.token, grant).apply {
                        val day = api.objectAt("/today", session.token)
                        put("dayOverview", jsonObject("tasks" to day.getJSONArray("tasks"),
                            "childName" to day.text("childName"), "starBalance" to day.getInt("starBalance")))
                    }
                } else null
                "manage" -> if (grant != null) {
                    ManageData(
                        api.arrayAt("/tasks", session.token, grant),
                        api.arrayAt("/parent/rewards", session.token, grant),
                        api.optionalAt("/galo/schedule", session.token)?.rows("suggestedRewards").orEmpty()
                    )
                } else null
                "rewards" -> api.objectAt("/rewards", session.token)
                "periods" -> if (grant != null) {
                    val family = api.objectAt("/family", session.token, grant)
                    PeriodData(api.arrayAt("/periods", session.token, grant),
                        family.optJSONObject("settings"), familyZone(family))
                } else null
                else -> repository.refreshToday(session)
            }
        }, onError = {
            if (device === session && visiblyActive) {
                val stillCurrent = activeScreen == screen && grant == parentToken
                if (it is ApiError && it.code == "UNAUTHORIZED") showError(it)
                else if (stillCurrent && (!quiet || (it is ApiError && it.code == "PARENT_LOCKED"))) showError(it)
            }
            finishRefresh()
        }) { data ->
            try {
                if (device !== session || !visiblyActive) return@runIo
                if (data is TodayResult) {
                    val changed = today?.toString() != data.data?.toString() ||
                        offline != data.offline || data.message != null
                    applyToday(data)
                    if (screen == "today" && (changed || !quiet)) render()
                } else if (activeScreen == screen && grant == parentToken) {
                    when (activeScreen) {
                        "review" -> {
                            if (quiet && review?.toString() == data?.toString()) return@runIo
                            review = data as? JSONObject
                        }
                        "rewards" -> {
                            if (quiet && rewards?.toString() == data?.toString()) return@runIo
                            rewards = data as? JSONObject
                        }
                        "manage" -> {
                            val result = data as? ManageData ?: return@runIo
                            if (quiet && managedTasks?.toString() == result.tasks.toString() &&
                                managedRewards?.toString() == result.rewards.toString() &&
                                suggestions.toString() == result.suggestions.toString()) return@runIo
                            managedTasks = result.tasks
                            managedRewards = result.rewards
                            suggestions = result.suggestions
                        }
                        "periods" -> {
                            val result = data as? PeriodData ?: return@runIo
                            if (quiet && periods?.toString() == result.periods.toString() &&
                                familySettings?.toString() == result.settings?.toString() && periodZone == result.zone) return@runIo
                            periods = result.periods
                            familySettings = result.settings
                            periodZone = result.zone
                        }
                        else -> return@runIo
                    }
                    render()
                }
            } finally {
                finishRefresh()
            }
        }
    }

    private fun finishRefresh() {
        refreshing = false
        if (refreshRequested && !busy) {
            refreshRequested = false
            refresh(quiet = true)
        }
    }

    private fun pair(origin: String, code: String) {
        val validOrigin = enrollmentOrigin(origin) ?: return
        if (code.isBlank()) {
            views.message("Digite o código de pareamento.", false)
            return
        }
        perform({ repository.pair(validOrigin, code) }) { session ->
            device = session
            hideKeyboard()
            navigate("paired")
            startLiveConnection()
        }
    }

    private fun enrollmentOrigin(value: String): String? = apiOrigin(value, allowEmulatorHost = BuildConfig.DEBUG) ?: run {
        views.message("Use o endereço HTTPS completo da família.", false)
        null
    }

    private fun openEnrollment(origin: String) {
        val validOrigin = enrollmentOrigin(origin) ?: return
        openUri(Uri.parse("$validOrigin/parent/pair"))
    }

    private fun unlock(pin: String) {
        val session = device ?: return
        val generation = foregroundGeneration
        if (!ParentPin.isValid(pin)) {
            banner = "Digite de ${ParentPin.MIN_LENGTH} a ${ParentPin.MAX_LENGTH} dígitos."
            views.message(banner, false)
            return
        }
        perform({
            GaloApi(session.origin).objectAt("/parent/unlock", session.token, method = "POST", body = jsonObject("pin" to pin))
        }) { grant ->
            if (visiblyActive && foregroundGeneration == generation && device === session && screen == "pin") {
                parentToken = grant.getString("token")
                grantExpiry?.cancel()
                grantExpiry = activities.launch {
                    val expires = Instant.parse(grant.getString("expiresAt"))
                    delay(Duration.between(Instant.now(), expires).toMillis().coerceAtLeast(0))
                    if (parentToken != null) showError(ApiError(403, "PARENT_LOCKED", ""))
                }
                hideKeyboard()
                navigate("unlock")
            } else {
                revokeParent(session)
            }
        }
    }

    private fun taskAction(task: JSONObject, undo: Boolean) {
        if (undo || !task.optBoolean("requiresProof")) {
            submitTask(task, undo)
            return
        }
        if (busy) return
        if (!today.supportsCompletionProof()) {
            showError(ProofError(PROOF_SERVER_UPDATE))
            refresh()
            return
        }
        val session = device ?: return
        val date = today?.text("date") ?: return
        val selection = ProofSelection(task.getString("id"), date, session.localId)
        activeDialog = ProofDialogs(this).entry(task.getString("name"), pickPhoto = {
            if (availableProofTask(selection) != null) {
                proofSelection = selection
                try {
                    pickProofPhoto.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly))
                } catch (_: ActivityNotFoundException) {
                    proofSelection = null
                    showError(ProofError("Não foi possível abrir o seletor de fotos. Você pode enviar uma nota."))
                }
            }
        }) { proof -> submitProof(selection, proof) }
    }

    private fun availableProofTask(selection: ProofSelection): JSONObject? {
        if (!visiblyActive || screen != "today" || selection.sessionId != device?.localId ||
            selection.date != today?.text("date")
        ) return null
        return today?.rows("tasks")?.firstOrNull {
            it.optString("id") == selection.taskId && it.optString("status") in setOf("available", "rejected")
        }
    }

    private fun openSelectedProof() {
        if (!initialized || !visiblyActive) return
        val selection = proofSelection ?: return
        val uri = selectedProofUri ?: return
        proofSelection = null
        selectedProofUri = null
        if (availableProofTask(selection) == null) {
            if (selection.sessionId == device?.localId && screen == "today") {
                views.message("A tarefa mudou. Atualize para ver seu status.", offline)
                refresh()
            }
            return
        }
        val generation = foregroundGeneration
        runIo({
            val proof = decodeSelectedProof(contentResolver, uri)
            proof to previewProofPhoto(proof.bytes)
        }, onError = { error ->
            if (foregroundGeneration == generation && availableProofTask(selection) != null) showError(error)
        }) { (proof, image) ->
            val task = availableProofTask(selection)
            if (task != null && foregroundGeneration == generation) {
                activeDialog = ProofDialogs(this).photo(task.getString("name"), image) { submitProof(selection, proof) }
            }
        }
    }

    private fun submitProof(selection: ProofSelection, proof: TaskProof) {
        val task = availableProofTask(selection)
        if (task != null) submitTask(task, undo = false, proof = proof)
        else {
            views.message("A tarefa mudou. Atualize para ver seu status.", offline)
            refresh()
        }
    }

    private fun submitTask(task: JSONObject, undo: Boolean, proof: TaskProof? = null) {
        val session = device ?: return
        val taskId = task.getString("id")
        val snapshot = today
        perform({
            val update = repository.queueCompletion(taskId, undo, proof) ?: return@perform null
            update to if (undo) null else repository.headline(snapshot)
        }) { result ->
            if (device !== session) return@perform
            if (result == null) {
                banner = "A tarefa mudou. Atualize para ver seu status."
                render()
                refresh()
                return@perform
            }
            applyToday(result.first)
            if (undo) {
                render()
                refresh()
            } else {
                headline = result.second
                val tasks = result.first.data?.rows("tasks").orEmpty()
                celebratingTask = jsonObject(
                    "name" to task.optString("name"), "starValue" to task.optInt("starValue"),
                    "sentToday" to tasks.sentTaskCount(), "totalToday" to tasks.size,
                    "proofRecorded" to (proof != null)
                )
                if (!navigate("complete")) render()
                runIo({ repository.refreshToday(session) }) { updated ->
                    if (session === device) {
                        applyToday(updated)
                        if (screen == "today") render()
                    }
                }
            }
        }
    }

    private fun pickHeadline() {
        val snapshot = today
        runIo({ repository.headline(snapshot) }) {
            headlineLoading = false
            if (screen == "news") {
                headline = it
                render()
                markHeadlineSeen()
            }
        }
    }

    private fun markHeadlineSeen() {
        if (!visiblyActive || celebratingTask?.optBoolean("replay") == true) return
        val item = headline ?: return
        val session = device ?: return
        runIo({ repository.markSeen(item, session) }, onError = {
            if (it is ApiError && it.code == "UNAUTHORIZED") showError(it)
        }) {}
    }

    private fun reviewProofPhoto(item: JSONObject) {
        if (busy) return
        val session = device ?: return
        val grant = parentToken ?: return
        val generation = foregroundGeneration
        perform({
            val bytes = GaloApi(session.origin).proofPhoto(item.getString("id"), session.token, grant)
            previewProofPhoto(bytes)
        }) { image ->
            if (device === session && parentToken == grant && screen == "review" &&
                visiblyActive && foregroundGeneration == generation
            ) {
                activeDialog = ProofDialogs(this).photo(item.getString("taskName"), image)
            }
        }
    }

    private fun reviewCompletion(item: JSONObject, accept: Boolean) {
        fun submit(reason: String?) = command(
            "/completions/${segment(item.getString("id"))}/${if (accept) "approve" else "reject"}",
            parent = true, values = jsonObject("reason" to reason)
        )
        if (accept) submit(null)
        else activeDialog = views.reasonDialog("Recusar tarefa", ::submit)
    }

    private fun reviewRedemption(item: JSONObject, accept: Boolean) {
        command(
            "/redemptions/${segment(item.getString("id"))}/${if (accept) "fulfill" else "reject"}", parent = true
        )
    }

    private fun redeem(reward: JSONObject) {
        val approval = reward.optBoolean("requiresApproval", true)
        val action = if (approval) "Pedir" else "Resgatar"
        val detail = if (approval) "O pedido será enviado à família." else "O resgate é imediato."
        activeDialog = views.confirm(
            "$action ${reward.getString("name")}?",
            "${reward.optInt("starCost")} ★ · $detail", action
        ) { command("/rewards/${segment(reward.getString("id"))}/redeem", parent = false) }
    }

    private fun command(path: String, parent: Boolean, values: JSONObject = JSONObject()) {
        values.put("commandId", java.util.UUID.randomUUID().toString())
        mutate(path, "POST", values, parent)
    }

    private fun mutate(path: String, method: String, value: JSONObject? = null, parent: Boolean = true) {
        val session = device ?: return
        val grant = if (parent) parentToken ?: return else null
        perform({ GaloApi(session.origin).objectAt(path, session.token, grant, method, value) }) {
            banner = null
            refresh()
        }
    }

    private fun manageItem(item: JSONObject?, reward: Boolean) {
        activeDialog = views.itemDialog(item, reward) { value ->
            val route = if (reward) "/rewards" else "/tasks"
            if (item == null) mutate(route, "POST", value)
            else mutate("$route/${segment(item.getString("id"))}", "PUT", value)
        }
    }

    private fun removeItem(item: JSONObject, reward: Boolean) {
        activeDialog = views.confirm("Remover", item.getString("name"), "Remover") {
            val route = if (reward) "/rewards" else "/tasks"
            mutate("$route/${segment(item.getString("id"))}", "DELETE")
        }
    }

    private fun addSuggestedReward(item: JSONObject) {
        val description = listOfNotNull(item.text("matchDate"), item.text("matchTime"), item.text("competition"))
            .joinToString(" · ")
        val draft = jsonObject(
            "name" to item.getString("name"),
            "description" to description,
            "icon" to item.text("icon").orEmpty(),
            "starCost" to item.getInt("starCost"),
            "availability" to "unlimited",
            "requiresApproval" to true,
            "isActive" to true
        )
        activeDialog = views.itemDialog(draft, reward = true) { values ->
            mutate("/rewards", "POST", values)
        }
    }

    private fun createStarterRewards() {
        activeDialog = views.confirm("Criar prêmios padrão?",
            "Videogame (5 ★), filme (8 ★), sorvete (10 ★) e passeio (20 ★). Você pode editar os quatro depois.",
            "Criar prêmios") { mutate("/parent/rewards/defaults", "POST", JSONObject()) }
    }

    private fun editPeriodSettings() {
        val settings = familySettings ?: return
        activeDialog = views.periodSettings(settings) {
            mutate("/family", "PUT", jsonObject("settings" to it))
        }
    }

    private fun openFamilySettings() {
        val session = device ?: return
        val grant = parentToken ?: return
        val generation = foregroundGeneration
        val openingScreen = screen
        val api = GaloApi(session.origin)
        fun stillEditing() = visiblyActive && device === session && parentToken == grant &&
            foregroundGeneration == generation && screen == openingScreen

        perform({ api.objectAt("/family", session.token, grant) }) { family ->
            if (!stillEditing()) return@perform
            activeDialog = familySettingsDialog(this, family) { values, result ->
                if (!stillEditing()) return@familySettingsDialog
                runIo({ api.objectAt("/family", session.token, grant, "PUT", values) }, onError = { error ->
                    if (stillEditing()) {
                        if (error is ApiError && error.code in setOf("UNAUTHORIZED", "PARENT_LOCKED")) showError(error)
                        else result(getString(R.string.club_family_save_error))
                    }
                }) {
                    if (stillEditing()) {
                        result(null)
                        refresh()
                    }
                }
            }
        }
    }

    private fun openStarLedger() {
        val session = device ?: return
        val generation = foregroundGeneration
        perform({ GaloApi(session.origin).objectAt("/ledger", session.token) }) { ledger ->
            if (visiblyActive && device === session && foregroundGeneration == generation && screen == "rewards") {
                activeDialog = starLedgerDialog(this, ledger, familyZone(today))
            }
        }
    }

    private fun finishPeriod(period: JSONObject) {
        activeDialog = views.confirm("Encerrar período", "O saldo de estrelas da família permanece disponível.", "Encerrar") {
            mutate("/periods/${segment(period.getString("id"))}/complete", "POST", JSONObject())
        }
    }

    private fun lockParent() {
        val session = device
        if (parentToken != null && session != null) revokeParent(session)
        parentToken = null
        grantExpiry?.cancel()
        activeDialog?.dismiss()
        activeDialog = null
        clearParentData()
    }

    private fun revokeParent(session: DeviceSession) {
        runIo({
            GaloApi(session.origin).objectAt("/parent/lock", session.token, method = "POST", body = JSONObject())
        }, onError = {}) {}
    }

    private fun clearParentData() {
        review = null
        managedTasks = null
        managedRewards = null
        suggestions = emptyList()
        periods = null
        familySettings = null
        periodZone = null
    }

    private fun showError(error: Exception) {
        if (error is ApiError && error.code == "UNAUTHORIZED" && device != null) {
            pairAgain()
            return
        }
        if (error is ApiError && error.code == "PARENT_LOCKED") {
            val needsPin = visiblyActive && parentToken != null
            lockParent()
            navigate("go_to_today", reload = false)
            if (!needsPin) return
            navigate("parent")
        }
        banner = when ((error as? ApiError)?.code) {
            "INVALID_PIN" -> "PIN incorreto. Tente de novo."
            "INVALID_PAIR_CODE" -> "Código inválido ou vencido. Peça um código novo à família."
            "PARENT_LOCKED" -> "Seu acesso expirou. Digite o PIN para continuar."
            "PARENT_PIN_SETUP_REQUIRED" -> "Configure o PIN dos responsáveis no site da família."
            "PERIOD_CLOSED" -> "O período encerrado ainda abrange hoje."
            else -> if (error is ApiError || error is ProofError) error.message else {
                "Não foi possível conectar. Tente de novo."
            }
        }
        views.message(banner, offline && screen == "today")
    }

    private fun pairAgain(revoke: Boolean = false) {
        val oldSession = device
        device = null
        selectedProofUri = null
        proofSelection = null
        liveConnection?.cancel()
        offlineRetry?.cancel()
        midnight?.cancel()
        lockParent()
        today = null
        rewards = null
        headline = null
        clearParentData()
        runIo({ repository.clear(oldSession, revoke) }) {
            navigate("go_to_today", reload = false)
            navigate("pair")
        }
    }

    private fun hideKeyboard() {
        val focused = currentFocus ?: return
        getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(focused.windowToken, 0)
        focused.clearFocus()
    }

    private fun openNews(url: String) {
        val uri = Uri.parse(url)
        if (uri.scheme != "https" || uri.host.isNullOrBlank()) return
        openUri(uri)
    }

    private fun openUri(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: ActivityNotFoundException) {
            views.message("Instale um navegador para abrir este endereço.", false)
        }
    }

    private fun showCelebration(entering: Boolean) {
        val task = celebratingTask
        val sent = task?.optInt("sentToday") ?: 0
        val total = task?.optInt("totalToday") ?: 0
        val proofRecorded = task?.optBoolean("proofRecorded") == true
        val progress = when {
            sent !in 1..total -> ""
            proofRecorded -> getString(R.string.club_tasks_recorded, sent, total)
            sent == total -> getString(R.string.club_day_sent, sent, total)
            else -> getString(R.string.club_tasks_sent, sent, total)
        }
        val playback = goalPlayback
        val hidden = if (playback?.beforeImpact() == true) GOAL_REVEAL_IDS else emptySet()
        val card = cards.present("celebration", mapOf(
            "winProgress" to progress,
            "submissionState" to getString(if (proofRecorded) R.string.club_proof_recorded else R.string.club_completion_pending),
            "taskName" to task?.optString("name").orEmpty(),
            "taskStars" to "${task?.optInt("starValue") ?: 0} ★"
        ), invisibleIds = hidden) { target ->
            if (target == program.next(screen, "advance")) navigate("advance")
        }
        goalCard = card

        views.showGoal(playback) { timely ->
            if (visiblyActive && screen == "celebration" && goalPlayback === playback) {
                if (timely) confirmGoal() else goalHapticPending = false
                revealGoal(card, animate = timely)
            }
        }
        views.showProntoCard(card)
        if (entering && playback == null) confirmGoal()
    }

    private fun revealGoal(card: View, animate: Boolean) {
        GOAL_REVEAL_IDS.forEach { tag ->
            val view = card.findViewWithTag<View>(tag) ?: return@forEach
            view.animate().cancel()
            val showWithMotion = animate && view.visibility != View.VISIBLE
            view.alpha = if (showWithMotion) 0f else 1f
            view.visibility = View.VISIBLE
            if (showWithMotion) {
                view.animate().alpha(1f).setDuration(145).setInterpolator(DecelerateInterpolator()).start()
            }
        }
    }

    private fun confirmGoal() {
        if (!goalHapticPending) return
        goalHapticPending = false
        views.root.performHapticFeedback(HapticFeedbackConstants.CONFIRM)
    }

    private fun endGoalMotion() {
        goalPlayback?.stop()
        goalPlayback = null
        goalHapticPending = false
        goalCard?.let { revealGoal(it, animate = false) }
        goalCard = null
    }

    private fun showHeadline() {
        if (headlineLoading) {
            views.newsLoading(program.title("news"))
            return
        }
        val seen = today?.optJSONArray("shownIds")?.length() ?: 0
        val noNewHeadline = today?.rows("feed").orEmpty().isNotEmpty() || seen > 0
        val item = headline ?: if (noNewHeadline) {
            jsonObject("title" to "Você já viu as manchetes salvas",
                "body" to "Novas notícias aparecem aqui quando a família atualiza o aplicativo.")
        } else program.newsFallback
        val date = item.text("publishedAt") ?: item.text("date")
        val formatted = date?.let { value ->
            runCatching { Instant.parse(value).atZone(familyZone(today)).toLocalDate() }
                .recoverCatching { LocalDate.parse(value.take(10)) }.getOrNull()
                ?.format(DateTimeFormatter.ofPattern("dd/MM/uuuu", Locale.forLanguageTag("pt-BR")))
        }
        val isMatch = item.optString("kind") == "match"
        val byline = listOfNotNull(
            if (isMatch) "Próximo jogo" else null, item.text("source"), formatted,
            "Já lida".takeIf { item.optBoolean("revisited") && !isMatch },
            "Salva no aparelho".takeIf { offline && headline != null }
        ).filter(String::isNotBlank)
        val title = item.optString("title")
        val description = (item.text("summary") ?: item.text("body")).orEmpty()
        val summary = if (isMatch) listOfNotNull(item.text("time"), item.text("competition")).joinToString(" · ")
            else headlineExcerpt(title, description)
        views.showProntoCard(cards.present("news", mapOf(
            "headline" to title,
            "byline" to byline.joinToString(" · "),
            "summary" to summary
        )) { target ->
            if (target == program.next(screen, "dismiss")) navigate("dismiss")
        })
        if (!offline) item.text("url")?.takeIf { it.startsWith("https://") }?.let { url ->
            views.newsLink { openNews(url) }
        }
        if (celebratingTask != null) views.replayGoal { navigate("replay") }
    }

    private fun <T> perform(task: () -> T, success: (T) -> Unit) {
        if (busy) return
        val activeScreen = screen
        val session = device
        val grant = parentToken
        val generation = foregroundGeneration
        busy = true
        views.progress(true)
        runIo(task, onError = {
            busy = false
            views.progress(false)
            if (device === session && visiblyActive && foregroundGeneration == generation &&
                activeScreen == screen && grant == parentToken) showError(it)
            flushRequestedRefresh()
        }) {
            busy = false
            views.progress(false)
            success(it)
            flushRequestedRefresh()
        }
    }

    private fun flushRequestedRefresh() {
        if (refreshRequested && !refreshing) {
            refreshRequested = false
            refresh(quiet = true)
        }
    }

    private fun <T> runIo(task: () -> T, onError: (Exception) -> Unit = ::showError, success: (T) -> Unit) {
        activities.launch {
            val result = try {
                withContext(worker) { task() }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                onError(error)
                return@launch
            }
            success(result)
        }
    }

    private fun render(enteringCelebration: Boolean = false) {
        val title = program.title(screen)
        views.begin(screen)
        views.message(banner, offline && screen == "today" && today != null)
        views.progress(busy)
        val goBack: () -> Unit = { navigate("back") }
        val backToToday = R.string.club_back_today to goBack
        val refreshOption = R.string.club_refresh to { refresh() }
        when (screen) {
            "pair" -> if (device != null) {
                views.toolbar(back = backToToday)
                views.pairAnother(title) { openEnrollment(device?.origin.orEmpty()) }
            } else {
                views.toolbar()
                views.pair(title, BuildConfig.API_ORIGIN, ::pair, ::openEnrollment)
            }
            "pin" -> {
                views.toolbar(back = backToToday)
                views.pin(title, ::unlock)
            }
            "today", "rewards" -> {
                val onToday = screen == "today"
                val onParent: (() -> Unit)? = if (device?.role == "parent") ({ navigate("parent") }) else null
                val options = if (onToday) listOf(refreshOption, R.string.club_unlink to ::confirmUnlink) else
                    listOf(refreshOption)
                views.toolbar(back = backToToday.takeUnless { onToday }, parent = onParent, options = options)
                views.mainNavigation(
                    today = { if (!onToday) navigate("back") },
                    rewards = { if (onToday) navigate("rewards") },
                    news = {
                        headline = null
                        if (!onToday) navigate("go_to_today", reload = false)
                        navigate("news")
                    }
                )
                if (onToday) views.today(today, ::taskAction) else views.rewards(title, rewards, ::redeem, ::openStarLedger)
            }
            "celebration" -> showCelebration(enteringCelebration)
            "news" -> showHeadline()
            "review", "manage", "periods" -> {
                val reviewing = screen == "review"
                val back = if (reviewing) backToToday else R.string.club_back_reviews to goBack
                val extra: Pair<Int, () -> Unit> = if (reviewing) {
                    R.string.club_pair_another to { navigate("pair") }
                } else {
                    R.string.club_back_today to { navigate("lock") }
                }
                views.toolbar(title = getString(R.string.club_family), back = back,
                    options = listOf(refreshOption, extra, R.string.club_edit_family to ::openFamilySettings))
                views.familyNavigation { navigate(it) }
                when (screen) {
                    "review" -> views.review(title, review, { navigate("manage") }, ::reviewCompletion, ::reviewRedemption, ::reviewProofPhoto)
                    "manage" -> views.manage(
                        title, managedTasks, managedRewards, suggestions, familyZone(today),
                        ::manageItem, ::removeItem, ::addSuggestedReward, ::createStarterRewards
                    )
                    "periods" -> views.periods(
                        title, periods, familySettings, periodZone ?: familyZone(today), ::finishPeriod, ::editPeriodSettings,
                        { mutate("/periods/start", "POST", JSONObject()) }
                    )
                }
            }
        }
        views.finish()
    }

    private fun confirmUnlink() {
        activeDialog = views.confirm("Desvincular este aparelho?", "Será preciso um novo código.", "Desvincular") {
            pairAgain(revoke = true)
        }
    }
}

private const val CHILD_SCREEN_STATE = "child-screen"
private const val PROOF_SELECTION_STATE = "proof-selection"
private val GOAL_REVEAL_IDS = setOf("victory-titlebar", "task-stars")

private data class ManageData(
    val tasks: List<JSONObject>,
    val rewards: List<JSONObject>,
    val suggestions: List<JSONObject>
)

private data class PeriodData(val periods: List<JSONObject>, val settings: JSONObject?, val zone: ZoneId)

internal fun headlineExcerpt(title: String, description: String): String {
    val footer = "O post $title apareceu primeiro em Clube Atlético Mineiro."
    val excerpt = if (title.isNotBlank()) description.trimEnd().removeSuffix(footer).trimEnd() else description
    return excerpt.takeUnless { normalizedHeadline(it) == normalizedHeadline(title) }.orEmpty()
}

private fun normalizedHeadline(value: String): String =
    Normalizer.normalize(value, Normalizer.Form.NFD)
        .replace(Regex("\\p{M}+"), "")
        .lowercase(Locale.ROOT).replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim()

private data class ProofSelection(val taskId: String, val date: String, val sessionId: String) {
    fun save() = Bundle().apply {
        putString("task", taskId)
        putString("date", date)
        putString("session", sessionId)
    }

    companion object {
        fun restore(bundle: Bundle): ProofSelection? {
            val task = bundle.getString("task") ?: return null
            val date = bundle.getString("date") ?: return null
            val session = bundle.getString("session") ?: return null
            return ProofSelection(task, date, session)
        }
    }
}
