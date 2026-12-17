# فحص التغليف: Win64 Shipping

آخر فحص: 2026-12-17. قراءة فقط: **لم يُجرَّب أي بناء**، ولم يتغير أي إعداد. كل إصلاح هنا اقتراح يحتاج موافقة المالك.

**الخلاصة:** لم أجد في الملفات سبباً مؤكداً يوقف البناء نفسه. الموجود ثلاثة أشياء تمنع توزيع النسخة. الحكم على البناء يحتاج تجربة فعلية.

## يمنع

| # | المشكلة | الدليل | الإصلاح المقترح | الصاحب |
|---|---|---|---|---|
| 1 | إضافة ModelContextProtocol تدخل نسخة اللاعبين، وهي أداة للمحرر فيها خادم HTTP وعليها علامة منع التوزيع | `.uproject` يفعّلها بدون `TargetAllowList`. ملفها فيه `"NoRedist": true` ووحدتان `Runtime`، ولهما نواتج `UnrealGame/Shipping` في المحرك | قبل: `"Enabled": true`. بعد: السطر نفسه مع `"TargetAllowList": ["Editor"]` | steam-release |
| 2 | 9 أسئلة فيديو لن يظهر فيديوها عند أي لاعب | أصول `FileMediaSource` تشير إلى `C:/Users/<مستخدم آخر>/Downloads/`، والملفات ليست في المستودع | فيديوهات مرخّصة داخل `Content/Movies/` بمسار نسبي، أو إيقاف `GEO_VID_0001` إلى `GEO_VID_0009` | content-editor |
| 3 | 72 صورة و9 فيديوهات مستعملة في الأسئلة بلا ترخيص معروف | `licenses.md` | مصدر وترخيص لكل أصل، أو بديل | content-editor وui-art-lead |

البند 1: علامة `NoRedist` لم أجد في كود أداة البناء ما يطبّقها تلقائياً، فالأرجح أن البناء ينجح والأداة داخله. لذلك يلزم الإصلاح اليدوي.

## يُفضّل

| # | البند | الدليل | الإصلاح المقترح |
|---|---|---|---|
| 4 | AllToolsets للمحرر فقط | ملفها فيه `"EditorOnly": true` و`"NoRedist": true`، و`.uproject` لا يقيّدها | إضافة `"TargetAllowList": ["Editor"]` |
| 5 | إضافات MetaHuman وLiveLink مفعّلة بدون استعمال ظاهر | لا مرجع لها في `Content/` ولا `Source/`. بعضها فيه وحدات `Runtime` تدخل النسخة وتكبّرها | تقييدها بـ `Editor`، أو تعطيلها إذا أكد المالك أنها غير مطلوبة |
| 6 | نوع البناء الافتراضي Development | `DefaultGame.ini` بدون قسم التغليف، وقيمة المحرك `PPBC_Development` | قبل: غير مكتوب. بعد: `BuildConfiguration=PPBC_Shipping`، أو تمريره في أمر البناء |
| 7 | اسم اللعبة غير مكتوب | `GeneralProjectSettings` فيه `ProjectID` فقط | قبل: فارغ. بعد: `ProjectName=PartyKnowledge`، بعد تأكيد المالك للاسم |
| 8 | اسم الشركة فارغ | كما في 7 | `CompanyName=` الاسم الذي يختاره المالك |
| 9 | رقم الإصدار هو الافتراضي `1.0.0.0` | قيمة المحرك في `BaseGame.ini` | `ProjectVersion=0.1.0.0` حتى الإطلاق |
| 10 | قائمة الخرائط غير مكتوبة | لا يوجد `MapsToCook`. خريطة البدء `L_GameStage` مكتوبة في `DefaultEngine.ini` | إضافة `/Game/_Game/Map/L_GameStage` صراحةً |
| 11 | العربية غير مضمّنة في التغليف | القيم الافتراضية: `InternationalizationPreset=English` و`CulturesToStage=en` | إضافة `ar` والإعداد المناسب عند بدء الترجمة |
| 12 | تقارير الأعطال لا تدخل النسخة | القيمة الافتراضية `IncludeCrashReporter=False` | قرار لاحق مع سياسة الخصوصية |
| 13 | لا توجد أيقونة للعبة | لا يوجد مجلد `Build/` ولا ملف `.ico` | أيقونة من ui-art-lead في `Build/Windows/Application.ico` |
| 14 | المترجم أحدث من المفضّل | سجل البناء: `14.52.37032 is newer than latest preferred version 14.50.35717`. بناء المحرر نجح به | لا شيء الآن. أول مشتبه إذا فشل البناء |
| 15 | متطلبات الرسوميات عالية | DX12 وSM6 وLumen وRay Tracing مفعّلة في `DefaultEngine.ini` | قياس الأداء على Steam Deck وأجهزة متوسطة قبل تغيير أي قيمة |

## المجلدات التي تُغلَّف

- لا يوجد `bCookAll` ولا `DirectoriesToAlwaysCook` ولا `DirectoriesToNeverCook`. المتوقع أن يدخل ما تصل إليه خريطة البدء من مراجع فقط.
- `QuestionBank/` و`Relay/` و`Docs/` و`blueprints.txt` خارج `Content/`، فلا تدخل النسخة.
- مقطعا يوتيوب غير مذكورين في الأسئلة، والمتوقع ألا يدخلا. يُؤكَّد من سجل التغليف.
- أي أصل يُحمَّل باسمه نصاً، وليس بمرجع، قد يسقط من النسخة. لم يُفحص.
- لا تفعّل `bSkipEditorContent`: أصل `BP_AnswerPlatform` يستعمل `/Engine/EditorMeshes/AssetViewer/Floor_Mesh`.

## سليم

- `Partyknowledge.Target.cs` موجود ونوعه `Game`، والوحدة `Runtime`.
- `Partyknowledge.Build.cs` لا يعتمد على أي وحدة للمحرر.
- المحرك 5.8.4 مثبّت ومعه `UnrealGame-Win64-Shipping`، وVisual Studio وWindows SDK موجودان.
- خريطة البدء مكتوبة وموجودة.

## لم يُختبر

- بناء Shipping نفسه، وتشغيل النسخة خارج المحرك، واتصال الجوال بها.
- أخطاء التغليف التي لا تظهر إلا وقت الـ cook.

## الترتيب المقترح

1. موافقة المالك على البند 1، ومعه 4.
2. بناء تجريبي Shipping داخل `Saved/`، ثم تحديث هذا الملف من سجله.
3. البنود 6 إلى 10 دفعة واحدة بعد أن يختار المالك الاسم والشركة.
