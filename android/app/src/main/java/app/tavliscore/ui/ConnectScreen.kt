package app.tavliscore.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.tavliscore.data.ApiException
import app.tavliscore.data.Credentials
import app.tavliscore.data.JoinOffer
import app.tavliscore.data.NewAccount
import app.tavliscore.data.Repository
import app.tavliscore.domain.Names
import app.tavliscore.domain.t
import app.tavliscore.model.Player
import app.tavliscore.model.Role
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import kotlinx.coroutines.launch
import java.io.IOException

/** The very first screen on a new phone: only this phone, or a server. Settings can change it later. */
@Composable
fun FirstRun(repo: Repository) {
    var connect by rememberSaveable { mutableStateOf(false) }
    // The app was opened by an invite or by the website's QR code: that is the answer.
    val link by repo.connectLink.collectAsStateWithLifecycle()
    LaunchedEffect(link) { if (link != null) connect = true }
    BackHandler(connect) { connect = false }
    Box(Modifier.fillMaxSize().safeDrawingPadding()) {
        if (connect) {
            ConnectScreen(repo, back = { connect = false }) { }
        } else Page {
            Spacer(Modifier.height(36.dp))
            Text("Tavli Score", Modifier.fillMaxWidth(), fontSize = 30.sp, fontWeight = FontWeight.Black, color = T.felt, textAlign = TextAlign.Center)
            Muted(t("Welcome! How do you want to use the app?"), Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 22.dp), size = 16, align = TextAlign.Center)
            TCard(Modifier.fillMaxWidth()) {
                Text(t("Only on this phone"), fontWeight = FontWeight.Bold, fontSize = 18.sp, color = T.ink)
                Muted(t("Keep score for you and your friends. No account and no internet needed; everything stays on this phone."), Modifier.padding(vertical = 8.dp), size = 14)
                PrimaryButton(t("Use this phone only"), Modifier.fillMaxWidth()) { repo.useOffline() }
            }
            Spacer(Modifier.height(14.dp))
            TCard(Modifier.fillMaxWidth()) {
                Text(t("Connect to a server"), fontWeight = FontWeight.Bold, fontSize = 18.sp, color = T.ink)
                Muted(t("Share players and matches with your group, on every phone and on the website. For groups that run their own Tavli Score server."), Modifier.padding(vertical = 8.dp), size = 14)
                SecondaryButton(t("Connect"), Modifier.fillMaxWidth()) { connect = true }
            }
            Muted(t("You can change this later in Settings."), Modifier.fillMaxWidth().padding(top = 16.dp), size = 13, align = TextAlign.Center)
        }
    }
}

private enum class Way { signIn, invite, register }

/** A field's label, with a red asterisk when it must be filled in. */
@Composable
private fun Label(text: String, marked: Boolean) = Text(buildAnnotatedString {
    append(text)
    if (marked) withStyle(SpanStyle(color = T.danger)) { append(" *") }
})

/** First and last name, side by side. */
@Composable
fun NameFields(first: String, last: String, onFirst: (String) -> Unit, onLast: (String) -> Unit, markFirst: Boolean = false, markLast: Boolean = false) {
    val words = KeyboardOptions(capitalization = KeyboardCapitalization.Words)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        OutlinedTextField(first, { onFirst(it.take(Names.PART_MAX)) }, Modifier.weight(1f), label = { Label(t("First name"), markFirst) }, singleLine = true, keyboardOptions = words)
        OutlinedTextField(last, { onLast(it.take(Names.PART_MAX)) }, Modifier.weight(1f), label = { Label(t("Last name"), markLast) }, singleLine = true, keyboardOptions = words)
    }
}

/**
 * Connects the app to a Tavli server the user runs (or belongs to): signing in, using an invite, or
 * registering where the server allows it. The address can come from the QR code on the website's Account
 * page and from an invite's link or code, scanned here or with the phone's camera.
 */
@Composable
fun ConnectScreen(repo: Repository, back: (() -> Unit)? = null, done: () -> Unit) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val link by repo.connectLink.collectAsStateWithLifecycle()
    val saved = repo.settings.value.server
    var way by rememberSaveable { mutableStateOf(Way.signIn) }
    var url by rememberSaveable { mutableStateOf(saved?.url ?: "") }
    var first by rememberSaveable { mutableStateOf(saved?.me?.firstName ?: "") }
    var last by rememberSaveable { mutableStateOf(saved?.me?.lastName ?: "") }
    // Until an admin has filled in their names, someone from before 1.8 can only use their username.
    var byUsername by rememberSaveable { mutableStateOf(repo.settings.value.signInByUsername || (saved != null && saved.me.firstName == null)) }
    var user by rememberSaveable { mutableStateOf(saved?.me?.tag ?: "") }
    var number by rememberSaveable { mutableStateOf("") }
    var needNumber by rememberSaveable { mutableStateOf(false) }
    val password = rememberTextFieldState()
    val confirm = rememberTextFieldState()
    var pasted by rememberSaveable { mutableStateOf("") }
    var invite by rememberSaveable { mutableStateOf<String?>(null) }
    // The server said this person may register; with an invite, also who it is for.
    var offer by remember { mutableStateOf<JoinOffer?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun ask(block: suspend () -> Unit) {
        busy = true; error = null
        scope.launch {
            try {
                block()
            } catch (e: ApiException) {
                if (e.needNumber) { needNumber = true; number = "" } else error = e.message
            } catch (e: IOException) {
                error = t("Could not reach the server. Check the address and your connection.")
            } catch (e: IllegalArgumentException) {
                error = t("That server address is not valid.")
            }
            busy = false
        }
    }
    fun look(token: String?) = ask {
        val answer = repo.lookAtInvite(url, token)
        if (answer.forPlayer) { first = answer.firstName.orEmpty(); last = answer.lastName.orEmpty() }
        offer = answer
    }
    fun switchTo(w: Way) { way = w; error = null; offer = null; invite = null; needNumber = false }

    // A scanned, pasted or opened link fills in what it holds.
    LaunchedEffect(link) {
        val l = link ?: return@LaunchedEffect
        repo.clearConnectLink()
        switchTo(if (l.invite != null) Way.invite else Way.signIn)
        url = l.server
        l.user?.let { user = it; byUsername = true }
        if (l.invite != null) { invite = l.invite; look(l.invite) }
    }

    fun scan() {
        error = null
        val unavailable = t("The QR scanner is not available on this phone. Type the address or paste the link instead.")
        // A scanner that cannot start (no Play services, a broken module) shows a message, never a crash.
        runCatching {
            GmsBarcodeScanning.getClient(context).startScan()
                .addOnSuccessListener { code -> if (!repo.offerConnectLink(code.rawValue)) error = t("That is not a Tavli Score code.") }
                .addOnFailureListener { error = unavailable }
        }.onFailure { error = unavailable }
    }

    @Composable fun AddressField() = OutlinedTextField(
        url, { url = it; offer = null }, Modifier.fillMaxWidth(), label = { Text(t("Server address")) }, placeholder = { Text("tavli.example.com") }, singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false),
    )

    Page {
        PageTitle(t("Connect to a server"), action = back?.let { { TextButton(it) { Text(t("Back"), color = T.felt) } } })
        Row(Modifier.padding(bottom = 10.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            ChoiceChip(t("Sign in"), way == Way.signIn, Modifier.weight(1f)) { switchTo(Way.signIn) }
            ChoiceChip(t("Use an invite"), way == Way.invite, Modifier.weight(1f)) { switchTo(Way.invite) }
            ChoiceChip(t("Register"), way == Way.register, Modifier.weight(1f)) { switchTo(Way.register) }
        }
        TCard(Modifier.fillMaxWidth()) {
            val ready = offer
            when {
                way == Way.signIn -> {
                    SecondaryButton(t("Scan QR code"), Modifier.fillMaxWidth()) { scan() }
                    Muted(t("The code is on the website: Account → Connect the Android app."), Modifier.padding(top = 4.dp, bottom = 8.dp))
                    AddressField()
                    if (byUsername) {
                        OutlinedTextField(user, { user = it; needNumber = false }, Modifier.fillMaxWidth(), label = { Text(t("Username")) }, singleLine = true,
                            keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, capitalization = KeyboardCapitalization.None))
                    } else NameFields(first, last, { first = it; needNumber = false }, { last = it; needNumber = false })
                    OutlinedSecureTextField(password, Modifier.fillMaxWidth(), label = { Text(t("Password")) })
                    if (needNumber) {
                        OutlinedTextField(number, { number = it.filter(Char::isDigit).take(9) }, Modifier.fillMaxWidth().padding(top = 6.dp), label = { Text(t("Enter your number too")) },
                            placeholder = { Text("00001") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                        Muted(t("The number after the # in your username. It is on your profile."))
                    }
                    Spacer(Modifier.height(8.dp))
                    ErrorText(error)
                    val named = if (byUsername) user.isNotBlank() else first.isNotBlank() // someone may have no last name
                    PrimaryButton(if (busy) t("Signing in…") else t("Sign in"), Modifier.fillMaxWidth().padding(top = 6.dp),
                        enabled = !busy && url.isNotBlank() && named && password.text.isNotEmpty() && (!needNumber || number.isNotBlank())) {
                        ask {
                            repo.signIn(url, Credentials(first, last, user.trim().takeIf { byUsername }, if (needNumber) number else "", password.text.toString()))
                            done()
                        }
                    }
                    TextButton({ byUsername = !byUsername; needNumber = false; error = null }, Modifier.align(Alignment.CenterHorizontally)) {
                        Text(if (byUsername) t("Use your first and last name instead") else t("Use your username instead"), color = T.felt)
                    }
                    if (!byUsername) Muted(t("Account from before names were added? Use your username until an admin has filled in your name."), Modifier.fillMaxWidth(), align = TextAlign.Center)
                    Muted(t("Forgot your password? Ask an admin for a reset link."), Modifier.fillMaxWidth().padding(top = 6.dp), align = TextAlign.Center)
                }
                ready != null -> {
                    if (ready.forPlayer) Text(t("Hi {0}! Create your account.", first), fontWeight = FontWeight.Bold, color = T.ink)
                    else Text(t("Create your account"), fontWeight = FontWeight.Bold, color = T.ink)
                    Muted(url.removePrefix("https://"), size = 13)
                    if (ready.forPlayer) Muted(t("Your matches so far stay on your profile. Check that your name is right."), Modifier.padding(top = 4.dp), size = 13)
                    if (ready.role == Role.referee) Muted(t("You are joining as a referee: you can start and score matches."), Modifier.padding(top = 4.dp), size = 13)
                    if (ready.role == Role.guest) Muted(t("You are joining as a guest: you can look but not score."), Modifier.padding(top = 4.dp), size = 13)
                    Spacer(Modifier.height(6.dp))
                    NameFields(first, last, { first = it }, { last = it }, markFirst = true, markLast = ready.lastNameRequired)
                    Muted(t("Other players see your first name and the first letter of your last name."))
                    OutlinedSecureTextField(password, Modifier.fillMaxWidth(), label = { Label(t("Password"), true) })
                    Muted(t("At least 8 characters."))
                    OutlinedSecureTextField(confirm, Modifier.fillMaxWidth(), label = { Label(t("Repeat password"), true) })
                    Spacer(Modifier.height(8.dp))
                    ErrorText(error)
                    PrimaryButton(if (busy) t("Saving…") else t("Create account"), Modifier.fillMaxWidth().padding(top = 6.dp),
                        enabled = !busy && first.isNotBlank() && (last.isNotBlank() || !ready.lastNameRequired) && password.text.length >= 8 && confirm.text.isNotEmpty()) {
                        ask {
                            repo.join(url, NewAccount(first, last, password.text.toString(), confirm.text.toString()), invite, ready.ticket)
                            done()
                        }
                    }
                }
                way == Way.invite -> {
                    Muted(t("Ask someone who already plays there to make an invite in their settings. It works once, for 15 minutes."), size = 13)
                    Spacer(Modifier.height(8.dp))
                    PrimaryButton(t("Scan the invite's QR code"), Modifier.fillMaxWidth(), enabled = !busy) { scan() }
                    OutlinedTextField(pasted, { pasted = it }, Modifier.fillMaxWidth().padding(top = 8.dp), label = { Text(t("Or paste the invite link")) }, singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, autoCorrectEnabled = false))
                    Spacer(Modifier.height(8.dp))
                    ErrorText(error)
                    SecondaryButton(if (busy) t("Loading…") else t("Continue"), Modifier.fillMaxWidth().padding(top = 6.dp), enabled = !busy && pasted.isNotBlank()) {
                        if (repo.offerConnectLink(pasted) && repo.connectLink.value?.invite != null) pasted = ""
                        else { repo.clearConnectLink(); error = t("That is not an invite link. It looks like https://…/join?invite=…") }
                    }
                }
                else -> {
                    Muted(t("Works only where the server lets anyone register. Otherwise you need an invite."), size = 13)
                    AddressField()
                    Spacer(Modifier.height(8.dp))
                    ErrorText(error)
                    PrimaryButton(if (busy) t("Loading…") else t("Continue"), Modifier.fillMaxWidth().padding(top = 6.dp), enabled = !busy && url.isNotBlank()) { look(null) }
                }
            }
        }
        if (back == null) Muted(t("Your offline matches stay on the phone in their own space; Settings → Switch to offline brings them back."), Modifier.padding(top = 8.dp))
    }
}

/** Right after registering: the username and number they were given. */
@Composable
fun NewAccountDialog(me: Player, onClose: () -> Unit) = AlertDialog(
    onDismissRequest = onClose,
    title = { Text(t("Welcome, {0}!", me.firstName ?: me.name)) },
    text = {
        Column {
            Muted(t("Your username and number"), size = 14)
            Text(me.tag.orEmpty(), Modifier.padding(vertical = 6.dp), fontSize = 24.sp, fontWeight = FontWeight.Bold, color = T.felt)
            Muted(
                if (me.firstOnly) t("Sign in with your first name and the last name left empty, or with your username.")
                else t("Sign in with your first and last name, or with your username."),
                size = 14,
            )
            Muted(
                if (me.firstOnly) t("Other players see you as “{0}”.", me.name)
                else t("Other players see you as “{0}”. Your account settings can also show your last name on your profile.", me.name),
                Modifier.padding(top = 6.dp), size = 14,
            )
        }
    },
    confirmButton = { TextButton(onClose) { Text(t("Start"), color = T.felt) } },
)

/** Told once, after an admin filled in or changed someone's names: how they sign in from now on. */
@Composable
fun UsernameDialog(me: Player, onClose: () -> Unit) = AlertDialog(
    onDismissRequest = onClose,
    title = { Text(t("Your username is now {0}.", me.tag.orEmpty())) },
    text = { Text(t("Sign in with it, or with your first and last name. Your password is the same.")) },
    confirmButton = { TextButton(onClose) { Text(t("Got it"), color = T.felt) } },
)
