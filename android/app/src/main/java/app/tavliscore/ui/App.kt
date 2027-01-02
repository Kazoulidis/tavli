package app.tavliscore.ui

import androidx.compose.ui.text.TextStyle
import androidx.compose.material3.LocalTextStyle
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.text.BasicText
import app.tavliscore.domain.mayHaveQuestions
import app.tavliscore.domain.t
import app.tavliscore.domain.I18n
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.runtime.key
import android.graphics.Color.TRANSPARENT
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.LocalActivity
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import app.tavliscore.data.Mode
import app.tavliscore.data.Repository
import app.tavliscore.data.SyncStatus
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

@Composable
fun TavliRoot(repo: Repository) {
    val settings by repo.settings.collectAsStateWithLifecycle()
    val dark = settings.dark ?: isSystemInDarkTheme()
    val greek = settings.language?.let { it == "el" } ?: (LocalConfiguration.current.locales[0].language == "el")
    // Set before anything below is drawn; key() redraws every screen when the language changes.
    I18n.greek = greek
    // Status and navigation bar icons follow the app's own light/dark setting, not the phone's,
    // or they turn dark-on-dark (or light-on-light) when the two differ.
    val activity = LocalActivity.current as? ComponentActivity
    LaunchedEffect(activity, dark) {
        val style = if (dark) SystemBarStyle.dark(TRANSPARENT) else SystemBarStyle.light(TRANSPARENT, TRANSPARENT)
        activity?.enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
    }
    TavliTheme(dark = dark) {
        key(greek) {
            Surface(Modifier.fillMaxSize(), color = T.bg) {
                if (settings.mode == null) FirstRun(repo) else MainShell(repo)
            }
        }
    }
}

// ---------------------------------------------------------------- main

private data class Tab(val route: String, val label: String, val icon: ImageVector)

/** Two tabs either side of the round New Match button, like the website. The calendar opens from Matches. */
private val TABS = listOf(
    Tab("home", "Home", Icons.Filled.Home),
    Tab("history", "Matches", Icons.AutoMirrored.Filled.List),
    Tab("players", "Players", Icons.Filled.Person),
    Tab("h2h", "Head-to-Head", TavliIcons.Versus),
)

/** Pages reached from a tab that keep that tab lit. */
private val TAB_OF = mapOf("calendar" to "history")

/** Sync status and the Settings button, shown at the right of each main tab's title (there is no top bar). */
private val LocalTitleActions = staticCompositionLocalOf<(@Composable () -> Unit)?> { null }

@Composable
private fun MainShell(repo: Repository) {
    val nav = rememberNavController()
    val status by repo.status.collectAsStateWithLifecycle()
    val notice by repo.notice.collectAsStateWithLifecycle()
    val settings by repo.settings.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route ?: "home"
    val isAdmin = settings.mode == Mode.server && settings.server?.me?.role == app.tavliscore.model.Role.admin
    // Admins signed in to a server; offline mode has no roles and manages players in Settings.
    val showAdmin = isAdmin && settings.adminTab
    val scope = rememberCoroutineScope()
    // Seven quick taps on Home reveal the Admin Panel button (admins only); the Admin Panel can hide it again.
    var homeTaps by remember { mutableIntStateOf(0) }
    var lastHomeTap by remember { mutableLongStateOf(0L) }
    fun onHomeTap() {
        if (!isAdmin || settings.adminTab) return
        val now = System.currentTimeMillis()
        homeTaps = if (now - lastHomeTap < 1_500) homeTaps + 1 else 1
        lastHomeTap = now
        if (homeTaps >= 7) {
            homeTaps = 0
            repo.setAdminTab(true)
            scope.launch { snackbar.showSnackbar(t("Admin Panel unlocked: the shield at the top. You can hide it again in the Admin Panel.")) }
        }
    }

    // Keep abandoned-match rules applied, and stay in sync while the app is open.
    // Only while it is on screen: in the background, live notifications and SyncWorker do this.
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(settings.mode, lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                repo.expireStale()
                if (settings.mode == Mode.server) repo.sync()
                // With approvals in play, someone may be waiting for an answer: hear about it at once.
                if (mayHaveQuestions(repo.data.value, repo.settings.value.server?.me?.takeIf { settings.mode == Mode.server })) {
                    val wait = withTimeoutOrNull(15_000) { repo.followServer() } ?: 0
                    delay(wait.coerceIn(1_000, 15_000))
                } else delay(15_000)
            }
        }
    }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { repo.requestSync() }
    // A connect link (QR code or tavliscore:// link) opens the own-server page with it filled in.
    val link by repo.connectLink.collectAsStateWithLifecycle()
    LaunchedEffect(link) {
        if (link != null && route != "server") nav.navigate("server") { launchSingleTop = true }
    }
    val matchLink by repo.matchLink.collectAsStateWithLifecycle()
    LaunchedEffect(matchLink) {
        matchLink?.let { nav.navigate("match/$it") { popUpTo("home"); launchSingleTop = true }; repo.clearMatchLink() }
    }
    val newMatchAsked by repo.newMatchAsked.collectAsStateWithLifecycle()
    LaunchedEffect(newMatchAsked) {
        if (!newMatchAsked) return@LaunchedEffect
        if (repo.actor.canPlay) nav.navigate("new") { popUpTo("home"); launchSingleTop = true }
        repo.clearNewMatchAsked()
    }
    // What the server has to tell this person about their own account, once.
    val newAccount by repo.newAccount.collectAsStateWithLifecycle()
    val me = settings.server?.me?.takeIf { settings.mode == Mode.server }
    var usernameRead by remember { mutableStateOf(false) }
    newAccount?.let { NewAccountDialog(it) { repo.clearNewAccount() } }
    if (newAccount == null && me?.usernameNotice == true && !usernameRead) UsernameDialog(me) {
        usernameRead = true
        // Without a connection it is said again next time.
        scope.launch { runCatching { repo.usernameSeen() } }
    }
    if (settings.mode == Mode.server) ApprovalDialog(repo) { nav.navigate(it) { popUpTo("home"); launchSingleTop = true } }
    // Players from before 1.8 whose first and last name an admin still has to fill in.
    val data by repo.data.collectAsStateWithLifecycle()
    val toName = isAdmin && data.players.values.any { it.needsNames }
    LaunchedEffect(notice) {
        notice?.let { snackbar.showSnackbar(t(it), withDismissAction = true); repo.clearNotice() }
    }

    Scaffold(
        containerColor = T.bg,
        snackbarHost = { SnackbarHost(snackbar) },
        bottomBar = {
            // Table mode has the whole screen.
            if (route != "table/{uid}") BottomTabs(TABS, TAB_OF[route] ?: route, showNew = repo.actor.canPlay) { r ->
                if (r == "home") onHomeTap()
                // A tab always opens its own page. Restoring each tab's saved back stack brought back
                // whatever was open on top of it (a live match opened from History, say), so the tap
                // seemed to do nothing.
                nav.navigate(r) { popUpTo("home"); launchSingleTop = true }
            }
        },
    ) { pad ->
        // On the pages that have them, also while a back swipe shows two pages at once.
        val titleActions: @Composable () -> Unit = {
            if (settings.mode == Mode.server) SyncBadge(status) { nav.navigate("settings") }
            if (showAdmin) {
                IconButton({ nav.navigate("admin") { popUpTo("home"); launchSingleTop = true } }) {
                    Box {
                        Icon(TavliIcons.Shield, if (toName) t("Admin Panel: some players need their names filled in") else t("Admin Panel"), tint = if (route == "admin") T.felt else T.muted)
                        if (toName) RedDot(Modifier.align(Alignment.TopEnd))
                    }
                }
            }
            val update = settings.newVersion != null
            IconButton({ nav.navigate("settings") }) {
                Box {
                    Icon(Icons.Filled.Settings, if (update) t("Settings: a new version is available") else t("Settings"), tint = T.muted)
                    if (update) RedDot(Modifier.align(Alignment.TopEnd))
                }
            }
        }
        Routes(nav, repo, isAdmin, titleActions, pad)
    }
}

@Composable
private fun RedDot(modifier: Modifier) = Box(modifier.size(10.dp).background(T.bg, CircleShape).padding(1.dp).background(T.danger, CircleShape))

/**
 * The bottom bar, as on the website: two tabs, the round New Match button raised
 * above the bar in the middle, two tabs. Without the button (guests) the four
 * tabs share the width.
 */
@Composable
private fun BottomTabs(tabs: List<Tab>, route: String, showNew: Boolean, onPick: (String) -> Unit) {
    val half = (tabs.size + 1) / 2
    // Not clipped, so the round button can rise above the bar's top edge.
    Box(Modifier.fillMaxWidth()) {
        Surface(color = T.surface, shadowElevation = 3.dp) {
            Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 2.dp, vertical = 6.dp)) {
                for (t in tabs.take(half)) TabButton(t, route == t.route, onPick)
                if (showNew) Spacer(Modifier.weight(1f))
                for (t in tabs.drop(half)) TabButton(t, route == t.route, onPick)
            }
        }
        if (showNew) {
            val selected = route == "new"
            Box(
                Modifier.align(Alignment.TopCenter).offset(y = (-18).dp).size(58.dp)
                    .shadow(6.dp, CircleShape).clip(CircleShape)
                    .background(if (selected) T.feltStrong else T.felt)
                    .border(4.dp, T.bg, CircleShape)
                    .clickable(onClickLabel = t("New Match")) { if (!selected) onPick("new") }, // tapped again, it would empty the form
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Filled.Add, t("New Match"), Modifier.size(30.dp), tint = T.onFelt) }
        }
    }
}

@Composable
private fun RowScope.TabButton(tab: Tab, selected: Boolean, onPick: (String) -> Unit) {
    val color = if (selected) T.felt else T.muted
    Column(
        Modifier.weight(1f).clip(RoundedCornerShape(12.dp)).clickable { onPick(tab.route) }.padding(vertical = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier.clip(RoundedCornerShape(16.dp)).background(if (selected) T.feltSoft else Color.Transparent).padding(horizontal = 8.dp, vertical = 4.dp),
        ) { Icon(tab.icon, null, tint = color) }
        // Shrinks to fit on a narrow phone with large text ("Head-to-Head", "Αντίπαλοι").
        BasicText(
            t(tab.label),
            style = LocalTextStyle.current.merge(TextStyle(color = color, fontSize = 11.sp, lineHeight = 16.sp, fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal)),
            maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis,
            autoSize = TextAutoSize.StepBased(minFontSize = 8.sp, maxFontSize = 11.sp, stepSize = 0.5.sp),
        )
    }
}

@Composable
private fun SyncBadge(status: SyncStatus, onClick: () -> Unit) {
    val (text, color) = when (status) {
        SyncStatus.Idle -> t("Synced") to T.felt
        SyncStatus.Syncing -> t("Syncing…") to T.muted
        is SyncStatus.Offline -> (if (status.pending > 0) t("{0} to upload", status.pending) else t("Offline")) to T.wood
        is SyncStatus.Failed -> t("Sync problem") to T.danger
        SyncStatus.SignedOut -> t("Sign in again") to T.danger
    }
    Text(text, Modifier.clickable(onClick = onClick).padding(horizontal = 6.dp, vertical = 12.dp), color = color, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
}

/** Every page change is the same quick fade: opening, tabs and going back. */
private const val FADE_MS = 200

@Composable
private fun Routes(nav: NavHostController, repo: Repository, isAdmin: Boolean, titleActions: @Composable () -> Unit, pad: PaddingValues) {
    val open: (String) -> Unit = { nav.navigate(it) }
    // [whole]: behind the phone's own bars and camera too.
    fun NavGraphBuilder.page(route: String, whole: Boolean = false, content: @Composable (NavBackStackEntry) -> Unit) = composable(route) { entry ->
        val actions = titleActions.takeIf { TABS.any { it.route == route } || route == "admin" }
        CompositionLocalProvider(LocalTitleActions provides actions) {
            Box(Modifier.fillMaxSize().background(T.bg).then(if (whole) Modifier else Modifier.padding(pad))) { content(entry) }
        }
    }
    NavHost(
        nav, startDestination = "home",
        enterTransition = { fadeIn(tween(FADE_MS)) },
        exitTransition = { fadeOut(tween(FADE_MS)) },
        // Going back uses the same two. The manifest switches off Android's preview of a back swipe, which would
        // hold the fade half-way under the finger, with the text of two pages mixed.
    ) {
        page("home") { HomeScreen(repo, open) }
        page("history") { HistoryScreen(repo, open) }
        page("players") { PlayersScreen(repo, open) }
        page("h2h") { HeadToHeadScreen(repo, open) }
        page("calendar") { CalendarScreen(repo, open) }
        page("settings") { SettingsScreen(repo, open) }
        page("alerts") { AlertsScreen(repo) }
        page("server") { ConnectScreen(repo) { nav.popBackStack("home", inclusive = false) } }
        page("admin") {
            if (isAdmin) AdminScreen(repo) { repo.setAdminTab(false); nav.navigate("home") { popUpTo("home"); launchSingleTop = true } }
        }
        page("new") { NewMatchScreen(repo) { uid -> nav.popBackStack(); open("match/$uid") } }
        page("past") { PastMatchScreen(repo) { uid -> nav.popBackStack(); open("match/$uid") } }
        page("match/{uid}") { MatchScreen(repo, it.arguments?.getString("uid") ?: "", open) { nav.popBackStack() } }
        page("table/{uid}", whole = true) { entry ->
            val first = entry.arguments?.getString("uid") ?: ""
            TableScreen(repo, first) { last ->
                nav.popBackStack()
                // After a rematch, its page takes the place of the first match's.
                if (last != first) { nav.popBackStack(); open("match/$last") }
            }
        }
        page("player/{uid}") { PlayerScreen(repo, it.arguments?.getString("uid") ?: "", open) }
        page("pair/{a}/{b}") { PairScreen(repo, it.arguments?.getString("a") ?: "", it.arguments?.getString("b") ?: "", open) }
    }
}

/** Standard scrolling page body with phone-friendly side padding. */
@Composable
fun Page(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp).padding(bottom = 24.dp),
        content = content,
    )
}

@Composable
fun PageTitle(title: String, subtitle: String? = null, action: (@Composable () -> Unit)? = null) {
    // Against the top, so the icons stay in the same place on every tab, however long the text under the title is.
    val align = if (subtitle != null) Alignment.Top else Alignment.CenterVertically
    Row(Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 8.dp), verticalAlignment = align) {
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 24.sp, fontWeight = FontWeight.Bold, color = T.ink)
            if (subtitle != null) Muted(subtitle, size = 13)
        }
        action?.invoke()
        Row(verticalAlignment = Alignment.CenterVertically) { LocalTitleActions.current?.invoke() }
    }
}
