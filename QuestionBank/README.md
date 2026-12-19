# Question bank

`Questions.csv` is the master copy of every question. Edit it, check it, then reimport it into Unreal.

## Files

| File | What it is |
|---|---|
| `Questions.csv` | The master file. Edit this one (Excel, Google Sheets, or any text editor). Save as CSV UTF-8. |
| `Build-QuestionBank.ps1` | Checks every question and builds the file Unreal imports. |
| `DT_QuestionBank.csv` | Built by the script. Don't edit it by hand. |
| `Questions_AR.csv` | Arabic texts. Same columns and IDs as `Questions.csv`; only the question and answers differ. |
| `DT_QuestionBank_AR.csv` | Built by the script from `Questions_AR.csv`. Don't edit it by hand. |

## Columns in `Questions.csv`

| Column | Notes |
|---|---|
| `ID` | Stable ID like `SCI_PHY_0001`. Leave it empty for a new question: the script gives it the next free ID. Never reuse or change an ID. |
| `MainCategory`, `SubCategory` | For a new category, add its 3-letter code to the lists at the top of the script. |
| `Difficulty` | `Easy`, `Medium` or `Hard`. |
| `Question`, `Answer1`–`Answer4` | The text. |
| `CorrectAnswer` | `A`, `B`, `C` or `D` (Answer1 = A). The game shuffles the order anyway. |
| `QuestionVideo`, `QuestionImage` | Optional asset paths. |
| `UseImageAnswers`, `AnswerImage1`–`4` | For picture answers (not shown in the game yet: task 100). |

## Steps

1. Edit `Questions.csv` and save it.
2. Run the check and build, in PowerShell from the project folder:

   ```powershell
   powershell -ExecutionPolicy Bypass -File QuestionBank\Build-QuestionBank.ps1
   ```

   It stops with a list of errors if anything is wrong. Use `-CheckOnly` to check without building.
3. In Unreal, right-click `Content/_Game/Data/DT_QuestionBank` > **Reimport**.
4. Save `DT_QuestionBank` and commit both `QuestionBank/` files and the asset.

## Arabic

Build `DT_QuestionBank_AR.csv` from `Questions_AR.csv`:

```powershell
powershell -ExecutionPolicy Bypass -File QuestionBank\Build-QuestionBank.ps1 -Language AR
```

It never gives IDs or changes `Questions_AR.csv`. A missing ID, an ID that is not in `Questions.csv`, or any other column that differs from the English row is an error, and nothing is built. After you change an English row's category, difficulty, correct answer or media, change the Arabic row too.

## What the check catches

Errors (the build stops):
- empty category, question or answer; not exactly 4 answers
- two answers that are the same
- `CorrectAnswer` not A–D; difficulty not Easy/Medium/Hard
- the correct answer written inside the question
- the same question twice (allowed only for picture or video questions)
- missing, badly formed or duplicate IDs

Warnings: extra spaces. It also prints how many Easy / Medium / Hard questions each sub-category has.
