$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$state = [Console]::In.ReadToEnd() | ConvertFrom-Json
$f = New-Object Windows.Forms.Form
$f.Text = 'TikControl | Windows controller'
$f.StartPosition = 'CenterScreen'
$f.ClientSize = New-Object Drawing.Size(560,575)
$f.FormBorderStyle = 'FixedDialog'
$f.MaximizeBox = $false
$f.BackColor = [Drawing.ColorTranslator]::FromHtml('#191935')
$f.ForeColor = [Drawing.Color]::White
$f.Font = New-Object Drawing.Font('Segoe UI',10)
function Control($kind,$text,$x,$y,$w,$h) {
  $c = New-Object ("Windows.Forms."+$kind)
  $c.Text = $text
  $c.SetBounds($x,$y,$w,$h)
  $f.Controls.Add($c)
  return $c
}
$title = Control Label 'TikControl' 28 18 490 43
$title.Font = New-Object Drawing.Font('Segoe UI',21,[Drawing.FontStyle]::Bold)
$sub = Control Label 'Read-only router connection' 30 66 500 25
$sub.ForeColor = [Drawing.Color]::LightSteelBlue
if ($state.saved) { $sub.Text = 'Saved on this Windows account. Leave password blank to reuse.' }
$null = Control Label 'Router address' 30 105 325 22
$ip = Control TextBox $state.ip 30 130 330 30
$null = Control Label 'HTTPS port' 380 105 150 22
$port = Control TextBox $state.port 380 130 150 30
$null = Control Label 'Read-only username' 30 175 245 22
$user = Control TextBox $state.user 30 200 240 30
$null = Control Label 'Router password' 290 175 240 22
$pw = Control TextBox '' 290 200 240 30
$pw.UseSystemPasswordChar = $true
$null = Control Label 'Public CA certificate' 30 245 470 23
$ca = Control TextBox $state.ca 30 270 402 30
$browse = Control Button 'Browse' 440 268 90 31
$browse.Add_Click({
  $dialog = New-Object Windows.Forms.OpenFileDialog
  $dialog.Filter = 'Certificate (*.crt, *.pem, *.cer)|*.crt;*.pem;*.cer'
  if ($dialog.ShowDialog() -eq 'OK') { $ca.Text = $dialog.FileName }
  $dialog.Dispose()
})
$save = Control CheckBox 'Remember on this PC with Windows encryption' 30 310 510 30
$save.Checked = $true
$null = Control Label 'Action' 30 355 330 22
$action = Control ComboBox '' 30 380 330 30
$action.DropDownStyle = 'DropDownList'
$action.Items.AddRange([object[]]@('Connect to dashboard','Run diagnostics','Coin and voucher test','Endurance test','Acceptance report','Start at Windows sign-in','Remove from Windows startup'))
$action.SelectedIndex = 0
$null = Control Label 'Minutes' 380 355 140 22
$minutes = Control NumericUpDown '' 380 380 150 30
$minutes.Maximum = 10080
$minutes.Minimum = 1
$minutes.Value = 60
$minutes.Enabled = $false
$action.Add_SelectedIndexChanged({$minutes.Enabled = ($action.SelectedIndex -eq 3)})
$tip = Control Label 'Use a dedicated read-only account. Keep the terminal open while connected.' 30 430 500 48
$tip.ForeColor = [Drawing.Color]::LightSteelBlue
$forget = Control Button 'Forget saved profile' 30 502 175 42
$forget.Enabled = [bool]$state.exists
$forget.Add_Click({
 if ([Windows.Forms.MessageBox]::Show('Remove this saved connection from this PC?', 'TikControl','YesNo','Question') -eq 'Yes') {
   $f.DialogResult = 'Abort'
 }
})
$go = Control Button 'Continue' 317 502 213 42
$go.FlatStyle = 'Flat'
$go.FlatAppearance.BorderSize = 0
$go.BackColor = [Drawing.ColorTranslator]::FromHtml('#6a55eb')
$go.DialogResult = 'OK'
$f.AcceptButton = $go
$f.Add_Shown({ if ($state.saved) { $go.Focus() | Out-Null } else { $pw.Focus() | Out-Null } })
$result = $f.ShowDialog()
if ($result -eq 'Abort') { [Console]::Write('{"forget":true}') }
if ($result -eq 'OK') {
  $outputData = @{ip=$ip.Text.Trim();port=$port.Text.Trim();user=$user.Text.Trim();ca=$ca.Text.Trim();password=$pw.Text;save=$save.Checked;action=$action.SelectedIndex;minutes=[int]$minutes.Value}
  [Console]::Write(($outputData | ConvertTo-Json -Compress))
}
$f.Dispose()
