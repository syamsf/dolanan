package dev.phonetennis.controller.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.collectAsState
import dev.phonetennis.controller.AppViewModel
import dev.phonetennis.controller.R

@Composable
fun JoinScreen(vm: AppViewModel, serverError: String?) {
    val form by vm.form.collectAsState()
    val left by vm.leftHanded.collectAsState()
    val local by vm.localError.collectAsState()
    val focus by vm.focusName.collectAsState()
    val nameFocus = remember { FocusRequester() }
    val context = LocalContext.current
    LaunchedEffect(focus) { if (focus > 0) nameFocus.requestFocus() }

    Screen {
        Logo()
        Text("Dolanan", style = MaterialTheme.typography.headlineLarge, color = Ball)
        OutlinedButton(onClick = { vm.scan(context) }, modifier = Modifier.fillMaxWidth()) {
            Text("Scan code")
        }
        Column2 {
            OutlinedTextField(
                value = form.address, onValueChange = vm::setAddress, label = { Text("Address") },
                placeholder = { Text("192.168.1.5:5173") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = form.room, onValueChange = vm::setRoom, label = { Text("Room") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = form.name, onValueChange = vm::setName, label = { Text("Name") },
                singleLine = true, modifier = Modifier.fillMaxWidth().focusRequester(nameFocus),
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Switch(checked = left, onCheckedChange = vm::setLeftHanded)
                Text("Left-handed")
            }
        }
        (local ?: serverError)?.let { Text(it, color = Warn) }
        Button(onClick = vm::join, modifier = Modifier.fillMaxWidth()) { Text("Join") }
    }
}

/** Scrollable column so the form survives the keyboard on small phones. */
@Composable
private fun Column2(content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    androidx.compose.foundation.layout.Column(
        Modifier.verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}

/** The app's icon: the launcher shows the middle two thirds of the drawing, and so does this. */
@Composable
private fun Logo() {
    Box(
        Modifier.size(84.dp).clip(RoundedCornerShape(19.dp)).background(colorResource(R.color.logo_tile)),
        contentAlignment = Alignment.Center,
    ) {
        Image(painterResource(R.drawable.ic_launcher_foreground), contentDescription = null, Modifier.requiredSize(126.dp))
    }
}
