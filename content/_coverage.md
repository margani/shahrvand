# Coverage map

The checklist the content tool works through. Format of each line:
`- [ ] folder/slug: English title / عنوان فارسی`. A box is ticked only when BOTH
`slug.md` and `slug.fa.md` exist and follow the page template. The audit
(`site/scripts/audit-content.mjs`) fails if a ticked page is missing or a page
exists that is not listed here. To add a topic, add a line first.

Page template (same headings in both languages): Definition, Why it matters,
How it works, Contested points, Examples, Sources, Further reading. Frontmatter:
`title`, `description`. Every factual claim has a source with an access date.

## foundations

- [x] foundations/what-is-politics: What is politics? / سیاست چیست؟
- [x] foundations/democracy: Democracy / دموکراسی
- [x] foundations/power-and-authority: Power and authority / قدرت و اقتدار
- [x] foundations/the-state: The state / دولت
- [x] foundations/legitimacy: Legitimacy / مشروعیت
- [x] foundations/civil-society: Civil society and public participation / جامعهٔ مدنی و مشارکت عمومی
- [x] foundations/political-ideologies: Political ideologies / ایدئولوژی‌های سیاسی
- [x] foundations/liberalism: Liberalism / لیبرالیسم
- [x] foundations/libertarianism: Libertarianism / لیبرتاریانیسم
- [x] foundations/conservatism: Conservatism / محافظه‌کاری
- [x] foundations/socialism-and-social-democracy: Socialism and social democracy / سوسیالیسم و سوسیال‌دموکراسی
- [x] foundations/nation-and-nationalism: Nation and nationalism / ملت و ناسیونالیسم
- [x] foundations/populism: Populism / پوپولیسم
- [x] foundations/authoritarianism-and-totalitarianism: Authoritarianism and totalitarianism / اقتدارگرایی و توتالیتاریسم
- [x] foundations/anarchism: Anarchism / آنارشیسم
- [x] foundations/fascism: Fascism / فاشیسم
- [x] foundations/feminism-and-politics: Feminism and politics / فمینیسم و سیاست
- [x] foundations/environmentalism: Political environmentalism / محیط‌زیست‌گرایی سیاسی
- [x] foundations/religion-and-politics: Religion and politics / دین و سیاست
- [x] foundations/secularism: Secularism / سکولاریسم
- [x] foundations/left-and-right: Left and right / چپ و راست
- [x] foundations/political-culture: Political culture / فرهنگ سیاسی
- [x] foundations/political-theory-classics: Classic political thinkers / متفکران کلاسیک سیاست
- [x] foundations/freedom-and-liberty: Freedom and liberty / آزادی
- [x] foundations/justice-and-equality: Justice and equality / عدالت و برابری
- [x] foundations/sovereignty: Sovereignty / حاکمیت
- [x] foundations/political-participation: Political participation / مشارکت سیاسی
- [x] foundations/communism: Communism / کمونیسم
- [x] foundations/islamism: Political Islam (Islamism) / اسلام سیاسی (اسلام‌گرایی)

## institutions

- [x] institutions/constitutions: Constitutions / قانون اساسی
- [x] institutions/elections-and-voting-systems: Elections and voting systems / انتخابات و نظام‌های رأی‌گیری
- [x] institutions/separation-of-powers: Separation of powers / تفکیک قوا
- [x] institutions/judiciary-and-courts: Judiciary and courts / قوهٔ قضائیه و دادگاه‌ها
- [x] institutions/parliaments-and-legislatures: Parliaments and legislatures / پارلمان‌ها و مجالس قانون‌گذاری
- [x] institutions/political-parties: Political parties / احزاب سیاسی
- [x] institutions/party-systems: Party systems / نظام‌های حزبی
- [x] institutions/political-regimes: Political regimes / رژیم‌های سیاسی
- [x] institutions/presidential-and-parliamentary-systems: Presidential and parliamentary systems / نظام‌های ریاستی و پارلمانی
- [x] institutions/federalism-and-unitary-states: Federalism and unitary states / فدرالیسم و دولت‌های یکپارچه
- [x] institutions/local-government: Local government and decentralisation / حکومت محلی و تمرکززدایی
- [x] institutions/bureaucracy: Bureaucracy and the civil service / دیوان‌سالاری و خدمات کشوری
- [x] institutions/military-and-politics: The military and politics / ارتش و سیاست
- [x] institutions/interest-groups-and-lobbying: Interest groups and lobbying / گروه‌های ذی‌نفع و لابی‌گری
- [x] institutions/referendums-and-direct-democracy: Referendums and direct democracy / همه‌پرسی و دموکراسی مستقیم
- [x] institutions/public-budget-and-taxes: Public budgets and taxes / بودجهٔ عمومی و مالیات
- [x] institutions/corruption-and-accountability: Corruption and accountability / فساد و پاسخ‌گویی
- [x] institutions/monarchies-and-republics: Monarchies and republics / پادشاهی و جمهوری
- [x] institutions/how-laws-and-policies-are-made: How laws and policies are made / قانون و سیاست عمومی چگونه ساخته می‌شوند
- [x] institutions/election-integrity: Election integrity / سلامت انتخابات
- [x] institutions/emergency-powers: Emergency powers / اختیارات اضطراری
- [x] institutions/money-in-politics: Money in politics / پول در سیاست

## rights

- [x] rights/rights-and-rule-of-law: Rights and the rule of law / حقوق و حاکمیت قانون
- [x] rights/human-rights-law: Human rights and international law / حقوق بشر و حقوق بین‌الملل
- [x] rights/freedom-of-expression: Freedom of expression / آزادی بیان
- [x] rights/minority-rights: Minority rights / حقوق اقلیت‌ها
- [x] rights/racism-and-discrimination: Racism and discrimination / نژادپرستی و تبعیض
- [x] rights/gender-equality-and-law: Gender equality and the law / برابری جنسیتی و قانون
- [x] rights/citizenship: Citizenship / شهروندی
- [x] rights/protest-and-civil-disobedience: Protest and civil disobedience / اعتراض و نافرمانی مدنی
- [x] rights/social-movements: Social movements / جنبش‌های اجتماعی
- [x] rights/privacy-and-surveillance: Privacy and surveillance / حریم خصوصی و نظارت
- [x] rights/labour-rights-and-unions: Labour rights and trade unions / حقوق کار و اتحادیه‌های کارگری
- [x] rights/asylum-migration-and-refugees: Migration, asylum and refugees / مهاجرت، پناهندگی و آوارگان
- [x] rights/freedom-of-religion-and-belief: Freedom of religion and belief / آزادی دین و عقیده
- [x] rights/fair-trial-and-due-process: Fair trial and due process / دادرسی عادلانه
- [x] rights/economic-and-social-rights: Economic and social rights / حقوق اقتصادی و اجتماعی
- [x] rights/transitional-justice: Transitional justice / عدالت انتقالی

## media

- [x] media/how-news-is-made: How news is made / خبر چگونه ساخته می‌شود
- [x] media/fact-and-opinion: Fact, opinion and analysis / واقعیت، نظر و تحلیل
- [x] media/evaluating-sources: Evaluating sources / ارزیابی منابع
- [x] media/verifying-claims: Verifying claims / راستی‌آزمایی ادعاها
- [x] media/arguments-and-fallacies: Arguments and fallacies / استدلال و مغالطه
- [x] media/bias-and-framing: Bias and framing / سوگیری و چارچوب‌بندی
- [x] media/propaganda-and-disinformation: Propaganda and disinformation / پروپاگاندا و اطلاعات نادرست
- [x] media/reading-polls-and-statistics: Reading polls and statistics / خواندن نظرسنجی‌ها و آمار
- [x] media/public-opinion: Public opinion / افکار عمومی
- [x] media/social-media-and-politics: Social media and politics / شبکه‌های اجتماعی و سیاست
- [x] media/press-freedom: Press freedom and censorship / آزادی مطبوعات و سانسور
- [x] media/reading-a-political-speech: Reading a political speech / خواندن یک سخنرانی سیاسی
- [x] media/how-we-judge-political-claims: How our minds judge political claims / ذهن ما ادعاهای سیاسی را چگونه می‌سنجد
- [x] media/conspiracy-theories: Conspiracy theories / نظریه‌های توطئه
- [x] media/ai-and-synthetic-media: AI and synthetic media / هوش مصنوعی و رسانهٔ ساختگی

## economy

- [x] economy/political-economy: Political economy / اقتصاد سیاسی
- [x] economy/capitalism-and-markets: Capitalism and markets / سرمایه‌داری و بازار
- [x] economy/welfare-state: The welfare state / دولت رفاه
- [x] economy/inequality: Inequality / نابرابری
- [x] economy/inflation-and-unemployment: Inflation, unemployment and politics / تورم، بیکاری و سیاست
- [x] economy/globalisation-and-trade: Globalisation and trade / جهانی‌شدن و تجارت
- [x] economy/sanctions: Sanctions / تحریم‌ها
- [x] economy/resource-curse-and-rentier-states: Resource curse and rentier states / نفرین منابع و دولت رانتیر
- [x] economy/money-and-central-banks: Money and central banks / پول و بانک مرکزی
- [x] economy/development-and-poverty: Development and poverty / توسعه و فقر
- [x] economy/public-debt: Public debt / بدهی عمومی

## world

- [x] world/international-relations: International relations / روابط بین‌الملل
- [x] world/diplomacy: Diplomacy / دیپلماسی
- [x] world/united-nations: The United Nations / سازمان ملل متحد
- [x] world/war-peace-and-security: War, peace and security / جنگ، صلح و امنیت
- [x] world/regional-organisations: Regional organisations / سازمان‌های منطقه‌ای
- [x] world/democratisation-and-revolution: Democratisation, revolution and regime change / دموکراتیزاسیون، انقلاب و تغییر رژیم
- [x] world/colonialism-and-decolonisation: Colonialism and decolonisation / استعمار و استعمارزدایی
- [x] world/international-law-and-courts: International law and courts / حقوق بین‌الملل و دادگاه‌های جهانی
- [x] world/climate-politics: Climate politics / سیاست اقلیم
- [x] world/genocide-and-atrocity-crimes: Genocide and atrocity crimes / نسل‌کشی و جنایت‌های فجیع
- [x] world/nuclear-weapons-and-arms-control: Nuclear weapons and arms control / سلاح هسته‌ای و کنترل تسلیحات
- [x] world/terrorism-and-political-violence: Terrorism and political violence / تروریسم و خشونت سیاسی

## history

- [x] history/ancient-political-thought: Ancient political thought / اندیشهٔ سیاسی باستان
- [x] history/enlightenment-and-revolutions: The Enlightenment and the great revolutions / روشنگری و انقلاب‌های بزرگ
- [x] history/twentieth-century-politics: Politics in the twentieth century / سیاست در قرن بیستم
- [x] history/constitutional-movements-in-iran: Constitutional movements in Iran / جنبش‌های مشروطه‌خواهی در ایران
- [x] history/modern-iran-political-system: Iran's political system today / نظام سیاسی ایران امروز
- [x] history/history-of-human-rights: The history of human rights / تاریخ حقوق بشر
- [x] history/womens-suffrage: The struggle for women's suffrage / مبارزه برای حق رأی زنان
- [x] history/cold-war: The Cold War / جنگ سرد
