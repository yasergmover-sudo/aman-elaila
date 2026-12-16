//go:build windows

package main

// On demand only: read the text that is on screen in the window you are looking
// at. Nothing here runs in the background and nothing watches the keyboard; the
// parent has to ask each time, and a password box answers with nothing at all.

import (
	"encoding/json"
	"fmt"
	"strings"
)

const readWindowScript = `
[Console]::OutputEncoding=[Text.Encoding]::UTF8
try {
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
} catch { '{"ok":false,"error":"no uia"}'; exit }
$f=[System.Windows.Automation.AutomationElement]::FocusedElement
if ($f -eq $null) { '{"ok":false,"error":"مفيش نافذة في المقدمة"}'; exit }
$pw=$false
try { $pw=[bool]$f.GetCurrentPropertyValue([System.Windows.Automation.AutomationElement]::IsPasswordProperty) } catch {}
if ($pw) { '{"ok":false,"error":"المكان اللي عليه المؤشر خانة باسورد — مش هقراها"}'; exit }
# climb to the top-level window
$w=$f
try {
  $walker=[System.Windows.Automation.TreeWalker]::ControlViewWalker
  while ($true) {
    $p=$walker.GetParent($w)
    if ($p -eq $null) { break }
    if ($p.Current.ControlType -eq [System.Windows.Automation.ControlType]::Window) { $w=$p; break }
    $w=$p
  }
} catch {}
$title=$w.Current.Name
$parts=New-Object System.Collections.ArrayList
try {
  $all=$w.FindAll([System.Windows.Automation.TreeScope]::Subtree,
      (New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::IsPasswordProperty, $false)))
} catch { $all=$null }
if ($all -ne $null) {
  foreach ($e in $all) {
    try {
      if ($e.Current.IsOffscreen) { continue }
      $ct=$e.Current.ControlType.ProgrammaticName
      if ($ct -ne 'ControlType.Text' -and $ct -ne 'ControlType.Edit' -and $ct -ne 'ControlType.Document') { continue }
      $t=$e.Current.Name
      try {
        $vp=$e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
        if ($vp -ne $null) { $v=$vp.Current.Value; if ($v) { $t=$v } }
      } catch {}
      if ($t -and $t.Trim().Length -gt 0) {
        [void]$parts.Add($t.Trim())
        if ($parts.Count -ge 400) { break }
      }
    } catch {}
  }
}
$text = ($parts -join ([string][char]10))
if ($text.Length -gt 6000) { $text = $text.Substring(0,6000) }
@{ ok=$true; title=$title; text=$text; count=$parts.Count } | ConvertTo-Json -Compress
`

func readWindowText() (any, error) {
	out, err := hiddenCmd("powershell", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", readWindowScript).Output()
	s := strings.TrimSpace(string(out))
	if err != nil && s == "" {
		return nil, fmt.Errorf("قراءة النص فشلت (%v)", err)
	}
	var res map[string]any
	if jerr := json.Unmarshal([]byte(s), &res); jerr != nil {
		return nil, fmt.Errorf("النظام رجّع حاجة غير مفهومة")
	}
	if ok, _ := res["ok"].(bool); !ok {
		msg, _ := res["error"].(string)
		if msg == "" {
			msg = "مقدرتش أقرا النص"
		}
		return nil, fmt.Errorf("%s", msg)
	}
	return res, nil
}
