package app.tavliscore.ui

import androidx.compose.ui.text.TextStyle
import androidx.compose.material3.LocalTextStyle
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.foundation.text.BasicText
import app.tavliscore.domain.t
import app.tavliscore.domain.I18n
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.runtime.key
import android.graphics.Color.TRANSPARENT
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.LocalActivity
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.rememberTextFieldState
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
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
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
import androidx.navigationevent.NavigationEvent
import app.tavliscore.data.ApiException
import androidx.compose.ui.platform.LocalContext
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import app.tavliscore.data.Mode
import app.tavliscore.data.Repository
import app.tavliscore.data.SyncStatus
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.IOException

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
                MainShell(repo)
            }
        }
    }
}

// ---------------------------------------------------------------- own server (Settings → Advanced)

/**
 * Connects the app to a Tavli server the user runs (or belongs to). The address and username can come
 * from the QR code on the website's Account page, scanned here or with the phone's camera.
 */
@Composable
private fun ConnectScreen(repo: Repository, done: () -> Unit) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val link by repo.connectLink.collectAsStateWithLifecycle()
    val saved = repo.settings.value.server
    var url by remember { mutableStateOf(saved?.url ?: "") }
    var user by remember { mutableStateOf("") }
    val passState = rememberTextFieldState()
    val pass = passState.text.toString()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    // A scanned or opened QR code fills in the address and username; only the password is left.
    LaunchedEffect(link) {
        link?.let { url = it.server; it.user?.let { u -> user = u }; repo.clearConnectLink() }
    }

    Page {
        PageTitle(t("Own server"))
        Muted(t("For people who run their own Tavli Score server, or play in a group that does. Sign in with your website account. Scoring keeps working with no signal and syncs when the connection is back."), size = 13)
        TCard(Modifier.fillMaxWidth()) {
            SecondaryButton(t("Scan QR code"), Modifier.fillMaxWidth()) {
                error = null
                val unavailable = t("The QR scanner is not available on this phone. Type the address instead.")
                // A scanner that cannot start (no Play services, a broken module) shows a message, never a crash.
                runCatching {
                    GmsBarcodeScanning.getClient(context).startScan()
                        .addOnSuccessListener { code ->
                            if (!repo.offerConnectLink(code.rawValue)) error = t("That is not a Tavli Score server code.")
                        }
                        .addOnFailureListener { error = unavailable }
                }.onFailure { error = unavailable }
            }
            Muted(t("The code is on the website: Account → Connect the Android app."), Modifier.padding(top = 4.dp))
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(url, { url = it }, Modifier.fillMaxWidth(), label = { Text(t("Server address")) }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
            OutlinedTextField(user, { user = it }, Modifier.fillMaxWidth(), label = { Text(t("Username")) }, singleLine = true,
                keyboardOptions = KeyboardOptions(autoCorrectEnabled = false))
            OutlinedSecureTextField(passState, Modifier.fillMaxWidth(), label = { Text(t("Password")) })
            Spacer(Modifier.height(8.dp))
            ErrorText(error)
            PrimaryButton(if (busy) t("Signing in…") else t("Sign in"), Modifier.fillMaxWidth(), enabled = !busy && url.isNotBlank() && user.isNotBlank() && pass.isNotEmpty()) {
                busy = true; error = null
                scope.launch {
                    error = try {
                        repo.signIn(url, user.trim(), pass); null
                    } catch (e: ApiException) {
                        e.message?.let { t(it) }
                    } catch (e: IOException) {
                        t("Could not reach the server. Check the address and your connection.")
                    } catch (e: IllegalArgumentException) {
                        t("That server address is not valid.")
                    }
                    busy = false
                    if (error == null) done()
                }
            }
        }
        Muted(t("Your offline matches stay on the phone in their own space; Settings → Switch to offline brings them back."), Modifier.padding(top = 8.dp))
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
                delay(15_000)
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
    LaunchedEffect(notice) {
        notice?.let { snackbar.showSnackbar(t(it), withDismissAction = true); repo.clearNotice() }
    }

    Scaffold(
        containerColor = T.bg,
        snackbarHost = { SnackbarHost(snackbar) },
        bottomBar = {
            BottomTabs(TABS, TAB_OF[route] ?: route, showNew = repo.actor.canPlay) { r ->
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
                    Icon(TavliIcons.Shield, t("Admin Panel"), tint = if (route == "admin") T.felt else T.muted)
                }
            }
            val update = settings.newVersion != null
            IconButton({ nav.navigate("settings") }) {
                Box {
                    Icon(Icons.Filled.Settings, if (update) t("Settings: a new version is available") else t("Settings"), tint = T.muted)
                    if (update) Box(Modifier.align(Alignment.TopEnd).size(10.dp).background(T.bg, CircleShape).padding(1.dp).background(T.danger, CircleShape))
                }
            }
        }
        Box(Modifier.padding(pad)) { Routes(nav, repo, isAdmin, titleActions) }
    }
}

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
                    .clickable(onClickLabel = t("New Match")) { onPick("new") },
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

@Composable
private fun Routes(nav: NavHostController, repo: Repository, isAdmin: Boolean, titleActions: @Composable () -> Unit) {
    val open: (String) -> Unit = { nav.navigate(it) }
    // A page on the stack of pages: opaque, or a back swipe shows the text of two pages mixed. The thin line
    // around it lies off screen until the page slides.
    fun NavGraphBuilder.page(route: String, content: @Composable (NavBackStackEntry) -> Unit) = composable(route) { entry ->
        val background = T.bg
        val edge = T.line
        val actions = titleActions.takeIf { TABS.any { it.route == route } || route == "admin" }
        CompositionLocalProvider(LocalTitleActions provides actions) {
            Box(
                Modifier.fillMaxSize().drawBehind {
                    val w = 1.dp.toPx()
                    drawRect(edge, Offset(-w, 0f), Size(size.width + 2 * w, size.height))
                    drawRect(background)
                },
            ) { content(entry) }
        }
    }
    NavHost(
        nav, startDestination = "home",
        // The back swipe: the page follows the finger off the screen, and the one below stays still.
        predictivePopEnterTransition = { EnterTransition.None },
        predictivePopExitTransition = { edge -> slideOutHorizontally(tween(300, easing = LinearEasing)) { if (edge == NavigationEvent.EDGE_RIGHT) -it else it } },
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
    Row(Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 24.sp, fontWeight = FontWeight.Bold, color = T.ink)
            if (subtitle != null) Muted(subtitle, size = 13)
        }
        action?.invoke()
        LocalTitleActions.current?.invoke()
    }
}
