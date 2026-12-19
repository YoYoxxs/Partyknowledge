<#
.SYNOPSIS
  Checks the question master file and builds the CSV that Unreal imports into DT_QuestionBank.

.DESCRIPTION
  1. Reads QuestionBank\Questions.csv (the master file you edit in Excel / Google Sheets).
  2. Gives every row with an empty ID a new stable ID (e.g. SCI_PHY_0048) and saves the master.
  3. Checks every question (task 23). Any ERROR stops the build.
  4. Writes QuestionBank\DT_QuestionBank.csv in Unreal's DataTable format.
  Then in the editor: right-click DT_QuestionBank > Reimport.

  With -Language AR it reads Questions_AR.csv and writes DT_QuestionBank_AR.csv instead. It never gives
  IDs or changes the source: every row must match an ID in Questions.csv, and only the question and
  answer texts may differ from the English row.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File QuestionBank\Build-QuestionBank.ps1
  powershell -ExecutionPolicy Bypass -File QuestionBank\Build-QuestionBank.ps1 -CheckOnly
  powershell -ExecutionPolicy Bypass -File QuestionBank\Build-QuestionBank.ps1 -Language AR
#>
param(
    [switch]$CheckOnly,
    [ValidateSet('AR')][string]$Language
)

$ErrorActionPreference = 'Stop'
$here      = Split-Path -Parent $MyInvocation.MyCommand.Path
$master    = Join-Path $here 'Questions.csv'
$ueOut     = Join-Path $here 'DT_QuestionBank.csv'
$english   = $master
if ($Language) {
    $master = Join-Path $here "Questions_$Language.csv"
    $ueOut  = Join-Path $here "DT_QuestionBank_$Language.csv"
}
$utf8Bom   = New-Object System.Text.UTF8Encoding $true

# Category codes used in IDs: MAIN_SUB_0001. Add a line here when you add a category.
$mainCodes = @{
    'Science' = 'SCI'; 'Geography' = 'GEO'; 'Games' = 'GAM'; 'Anime' = 'ANI'; 'Movies' = 'MOV'
    'History' = 'HIS'; 'Sports' = 'SPO'; 'Food & Culture' = 'FOO'
}
$subCodes = @{
    'Physics' = 'PHY'; 'Chemistry' = 'CHE'; 'Biology' = 'BIO'; 'Astronomy' = 'AST'
    'Countries' = 'CTY'; 'Flags' = 'FLG'; 'Videos' = 'VID'
    'MOBA' = 'MOB'; 'Fighting' = 'FGT'; 'RPG' = 'RPG'; 'FPS' = 'FPS'; 'Battle Royale' = 'BRY'; 'Platformer' = 'PLT'
    'Shonen' = 'SHN'; 'Dark Fantasy' = 'DFN'; 'Sports' = 'SPT'; 'Isekai' = 'ISK'; 'Action' = 'ACT'; 'Sci-Fi' = 'SCF'; 'Thriller' = 'THR'
    'Fantasy' = 'FAN'; 'Animation' = 'ANM'; 'Horror' = 'HOR'; 'Historical Drama' = 'HDR'; 'Crime' = 'CRM'
    'Ancient Civilizations' = 'ANC'; 'Islamic History' = 'ISL'; 'Modern History' = 'MOD'; 'Inventions' = 'INV'
    'Football' = 'FTB'; 'Basketball' = 'BSK'; 'Olympics' = 'OLY'; 'Tennis' = 'TEN'
    'World Dishes' = 'DSH'; 'Arab Cuisine' = 'ARB'; 'Ingredients & Spices' = 'SPC'; 'Festivals & Traditions' = 'FST'
}

$columns = 'ID','MainCategory','SubCategory','Difficulty','Question','Answer1','Answer2','Answer3','Answer4','CorrectAnswer',
           'QuestionVideo','QuestionImage','UseImageAnswers','AnswerImage1','AnswerImage2','AnswerImage3','AnswerImage4'

if (-not (Test-Path $master)) { Write-Host "Missing $master" -ForegroundColor Red; exit 1 }
$rows = @(Import-Csv -Path $master -Encoding UTF8)

$errors   = New-Object System.Collections.Generic.List[string]
$warnings = New-Object System.Collections.Generic.List[string]
function Add-Err($id, $msg)  { $script:errors.Add(("{0,-14} {1}" -f $id, $msg)) }
function Add-Warn($id, $msg) { $script:warnings.Add(("{0,-14} {1}" -f $id, $msg)) }
function Clean($s) { if ($null -eq $s) { '' } else { [string]$s } }

# --- 1. Assign IDs to new rows (a translation must match the English rows instead) ---------
$idPattern = '^[A-Z]{3}_[A-Z]{3}_\d{4}$'
$assigned = 0
if ($Language) {
    $enRows = @{}
    foreach ($r in (Import-Csv -Path $english -Encoding UTF8)) { $enRows[$r.ID] = $r }
    $fixed = $columns | Where-Object { $_ -notmatch '^(Question|Answer[1-4])$' }
}
foreach ($r in $rows) {
    if ($Language) {
        $id = Clean $r.ID
        if ($id.Trim() -eq '') { Add-Err '(no ID)' "A translated row needs the ID of its English question. Question: $($r.Question)"; continue }
        $en = $enRows[$id]
        if (-not $en) { Add-Err $id "This ID is not in Questions.csv"; continue }
        foreach ($c in $fixed) {
            if ((Clean $r.$c) -cne (Clean $en.$c)) { Add-Err $id "$c must be the same as in Questions.csv (is '$($r.$c)', English has '$($en.$c)')" }
        }
        continue
    }
    if ((Clean $r.ID).Trim() -ne '') { continue }
    $m = (Clean $r.MainCategory).Trim(); $s = (Clean $r.SubCategory).Trim()
    if (-not $mainCodes.ContainsKey($m) -or -not $subCodes.ContainsKey($s)) {
        Add-Err '(no ID)' "No category code for '$m / $s'. Add it to the code lists at the top of this script. Question: $($r.Question)"
        continue
    }
    $prefix = $mainCodes[$m] + '_' + $subCodes[$s] + '_'
    $max = 0
    foreach ($o in $rows) {
        $oid = Clean $o.ID
        if ($oid.StartsWith($prefix)) { $n = [int]$oid.Substring($prefix.Length); if ($n -gt $max) { $max = $n } }
    }
    $r.ID = $prefix + ('{0:D4}' -f ($max + 1))
    $assigned++
}

# --- 2. Checks (task 23) -------------------------------------------------------------------
$seenIds = @{}
$seenText = @{}
$letters = 'A','B','C','D'
foreach ($r in $rows) {
    $id = Clean $r.ID
    if ($id -eq '') { continue }
    if ($id -notmatch $idPattern) { Add-Err $id "ID must look like SCI_PHY_0001" }
    if ($seenIds.ContainsKey($id)) { Add-Err $id "Duplicate ID" } else { $seenIds[$id] = $true }

    foreach ($c in 'MainCategory','SubCategory','Question') {
        if ((Clean $r.$c).Trim() -eq '') { Add-Err $id "$c is empty" }
    }
    foreach ($c in $columns) {
        $v = Clean $r.$c
        if ($v -ne $v.Trim()) { Add-Warn $id "$c has a leading or trailing space" }
        if ($v -match '  ') { Add-Warn $id "$c has a double space" }
    }
    if (@('Easy','Medium','Hard') -notcontains (Clean $r.Difficulty).Trim()) { Add-Err $id "Difficulty must be Easy, Medium or Hard (is '$($r.Difficulty)')" }

    $key = (Clean $r.CorrectAnswer).Trim().ToUpper()
    if ($letters -notcontains $key) { Add-Err $id "CorrectAnswer must be A, B, C or D (is '$($r.CorrectAnswer)')"; $key = $null }

    $useImages = (Clean $r.UseImageAnswers).Trim() -match '^(true|yes|1)$'
    if ($useImages) {
        foreach ($i in 1..4) { if ((Clean $r."AnswerImage$i").Trim() -eq '') { Add-Err $id "Image question: AnswerImage$i is empty" } }
    } else {
        $answers = 1..4 | ForEach-Object { (Clean $r."Answer$_").Trim() }
        if (@($answers | Where-Object { $_ -eq '' }).Count -gt 0) { Add-Err $id "Needs 4 answers (one is empty)" }
        $unique = @($answers | Where-Object { $_ -ne '' } | ForEach-Object { $_.ToLowerInvariant() } | Sort-Object -Unique)
        if ($unique.Count -lt @($answers | Where-Object { $_ -ne '' }).Count) { Add-Err $id "Two answers are the same" }
        if ($key) {
            $correct = $answers[[array]::IndexOf($letters, $key)]
            if ($correct.Length -ge 3 -and $correct -notmatch '^\d+$') {
                $pattern = '(?i)(?<![\p{L}\p{N}])' + [regex]::Escape($correct) + '(?![\p{L}\p{N}])'
                if ((Clean $r.Question) -match $pattern) { Add-Err $id "The correct answer '$correct' appears in the question" }
            }
        }
    }

    # Same question text twice is only allowed when the question shows a picture or a video.
    $hasMedia = ((Clean $r.QuestionVideo).Trim() -ne '') -or ((Clean $r.QuestionImage).Trim() -ne '')
    $t = (Clean $r.Question).Trim().ToLowerInvariant()
    if (-not $hasMedia -and $t -ne '') {
        if ($seenText.ContainsKey($t)) { Add-Err $id "Same question as $($seenText[$t])" } else { $seenText[$t] = $id }
    }
}

# --- 3. Report -----------------------------------------------------------------------------
Write-Host ""
Write-Host "Question bank: $($rows.Count) questions" -ForegroundColor Cyan
$rows | Group-Object { "{0} / {1}" -f $_.MainCategory, $_.SubCategory } | Sort-Object Name | ForEach-Object {
    $e = @($_.Group | Where-Object Difficulty -eq 'Easy').Count
    $m = @($_.Group | Where-Object Difficulty -eq 'Medium').Count
    $h = @($_.Group | Where-Object Difficulty -eq 'Hard').Count
    Write-Host ("  {0,-42} {1,3}   Easy {2,2}  Medium {3,2}  Hard {4,2}" -f $_.Name, $_.Count, $e, $m, $h)
}
if ($assigned -gt 0) { Write-Host "New IDs given: $assigned" -ForegroundColor Cyan }
foreach ($w in $warnings) { Write-Host "WARNING  $w" -ForegroundColor Yellow }
foreach ($e in $errors)   { Write-Host "ERROR    $e" -ForegroundColor Red }
Write-Host ("{0} errors, {1} warnings" -f $errors.Count, $warnings.Count) -ForegroundColor $(if ($errors.Count) { 'Red' } else { 'Green' })

if ($errors.Count -gt 0) { Write-Host "Fix the errors in $(Split-Path -Leaf $master), then run this again. Nothing was built." -ForegroundColor Red; exit 1 }
if ($CheckOnly) { exit 0 }

# --- 4. Save master (new IDs) and build the Unreal CSV ------------------------------------
function Csv-Field([string]$s) { '"' + $s.Replace('"', '""') + '"' }
function Ue-Str([string]$s)    { '"' + $s.Replace('\', '\\').Replace('"', '\"') + '"' }
function Ue-Obj([string]$s)    { if ($s.Trim() -eq '') { 'None' } else { $s.Trim() } }

if ($assigned -gt 0) {
    $lines = @(($columns | ForEach-Object { Csv-Field $_ }) -join ',')
    foreach ($r in $rows) { $lines += (($columns | ForEach-Object { Csv-Field (Clean $r.$_) }) -join ',') }
    [IO.File]::WriteAllLines($master, $lines, $utf8Bom)
}

$out = @('---,MainCategory,SubCategory,Difficulty,QuestionText,QuestionVideo,QuestionImage,UseImageAnswers,Answers,AnswerImages,CorrectAnswerIndex')
foreach ($r in $rows) {
    $useImages = (Clean $r.UseImageAnswers).Trim() -match '^(true|yes|1)$'
    if ($useImages) {
        $answers = '()'
        $images  = '(' + ((1..4 | ForEach-Object { Ue-Str (Clean $r."AnswerImage$_").Trim() }) -join ',') + ')'
    } else {
        $answers = '(' + ((1..4 | ForEach-Object { Ue-Str (Clean $r."Answer$_").Trim() }) -join ',') + ')'
        $images  = '()'
    }
    $out += @(
        (Clean $r.ID).Trim(),
        (Csv-Field (Clean $r.MainCategory).Trim()),
        (Csv-Field (Clean $r.SubCategory).Trim()),
        (Clean $r.Difficulty).Trim(),
        (Csv-Field (Clean $r.Question).Trim()),
        (Csv-Field (Ue-Obj (Clean $r.QuestionVideo))),
        (Csv-Field (Ue-Obj (Clean $r.QuestionImage))),
        $(if ($useImages) { 'True' } else { 'False' }),
        (Csv-Field $answers),
        (Csv-Field $images),
        [array]::IndexOf($letters, (Clean $r.CorrectAnswer).Trim().ToUpper())
    ) -join ','
}
[IO.File]::WriteAllLines($ueOut, $out, $utf8Bom)
Write-Host "Built $ueOut ($($rows.Count) rows). Now in Unreal: right-click $([IO.Path]::GetFileNameWithoutExtension($ueOut)) > Reimport." -ForegroundColor Green
exit 0
