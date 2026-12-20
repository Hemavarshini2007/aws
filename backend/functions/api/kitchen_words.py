"""Words grandmothers use while cooking, for Amazon Transcribe custom vocabularies (one per language).

Rules from the Transcribe docs: a multi-word phrase is joined with hyphens (never spaces), and every
character must be in that language's character set. Kept to the native script for Indian languages,
and to plain a-z for Indian English (which is how Hinglish / Tanglish words get spelt).
"""

# Indian English: the Hindi, Telugu, Tamil, Kannada... words people mix into English while cooking.
EN = """
andaaz andaaze-se thoda thoda-sa thodi-si zara-sa zara-si chutki chutki-bhar mutthi mutthi-bhar katori
chammach bada-chammach chhota-chammach glass tadka tarka chaunk bhuno bhunao ubaalo ubaal pakao dum
dhimi-aanch tez-aanch medium-flame low-flame sim haldi jeera rai sarson hing methi kasuri-methi ajwain
saunf elaichi laung dalchini tej-patta kalonji amchur garam-masala dhaniya pudina kadi-patta curry-leaves
adrak lahsun hari-mirch lal-mirch kashmiri-mirch imli gur jaggery ghee makhan malai dahi paneer besan
atta maida sooji rava poha chawal dal toor-dal arhar-dal moong-dal chana-dal urad-dal masoor-dal rajma
chole khoya mawa kesar kewra gulab-jal jowar bajra ragi sambar rasam upma idli dosa pongal payasam kheer
halwa ladoo pakora paratha roti phulka puri kachori biryani pulao khichdi raita chutney achaar masala
mixie mixer-grinder pressure-cooker cooker seeti whistle kadhai kadai tawa pateela handi belan chakla
konchem koncham inka uppu karam pasupu jeelakarra aavalu inguva menthulu karivepaku kottimeera allam
vellulli pachimirchi chintapandu bellam nuvvulu popu talimpu pappu konjam manjal kadugu seeragam
perungayam vendhayam karuveppilai kothamalli inji poondu puli vellam thalippu paruppu swalpa
oggarane kayi tengai thengai nariyal coconut-milk kopra
"""

HI = """
थोड़ा थोड़ा-सा थोड़ी-सी ज़रा-सा चुटकी चुटकी-भर मुट्ठी मुट्ठी-भर कटोरी चम्मच बड़ा-चम्मच छोटा-चम्मच गिलास
कड़ाही तवा तड़का छौंक भूनो उबालो पकाओ धीमी-आँच तेज़-आँच हल्दी जीरा राई सरसों हींग मेथी कसूरी-मेथी
अजवाइन सौंफ इलायची लौंग दालचीनी तेजपत्ता कलौंजी अमचूर गरम-मसाला धनिया पुदीना करी-पत्ता अदरक लहसुन
हरी-मिर्च लाल-मिर्च इमली गुड़ घी मक्खन मलाई दही पनीर बेसन आटा मैदा सूजी पोहा चावल दाल अरहर मूंग
चना उड़द मसूर राजमा छोले खोया केसर सीटी कुकर मिक्सी अंदाज़ अंदाज़े-से इतना ऐसे हलवा खीर लड्डू पकौड़ा
पराठा रोटी पूरी कचौरी बिरयानी पुलाव खिचड़ी रायता चटनी अचार मसाला
"""

TE = """
కొంచెం కాస్త చిటికెడు గుప్పెడు గరిటె చెంచా గ్లాసు కప్పు పోపు తాలింపు ఉప్పు కారం పసుపు జీలకర్ర ఆవాలు
ఇంగువ మెంతులు కరివేపాకు కొత్తిమీర పుదీనా అల్లం వెల్లుల్లి పచ్చిమిర్చి ఎండుమిర్చి చింతపండు బెల్లం నెయ్యి
పెరుగు పాలు బియ్యం పప్పు కందిపప్పు పెసరపప్పు శనగపప్పు మినపప్పు నువ్వులు సన్నని-మంట మంట కుక్కర్
విజిల్ మిక్సీ ఇంత ఇలా బాణలి పెనం పులిహోర పాయసం పచ్చడి
"""

TA = """
கொஞ்சம் சிறிது சிட்டிகை கைப்பிடி கரண்டி டம்ளர் கப் தாளிப்பு உப்பு காரம் மஞ்சள் சீரகம் கடுகு பெருங்காயம்
வெந்தயம் கறிவேப்பிலை கொத்தமல்லி புதினா இஞ்சி பூண்டு பச்சை-மிளகாய் காய்ந்த-மிளகாய் புளி வெல்லம் நெய்
தயிர் பால் அரிசி பருப்பு துவரம்-பருப்பு பாசிப்பருப்பு கடலைப்பருப்பு உளுத்தம்-பருப்பு எள் சிறு-தீ குக்கர்
விசில் மிக்ஸி இவ்வளவு இப்படி வாணலி தோசைக்கல் சாம்பார் ரசம் பாயசம் பொங்கல்
"""

MR = """
थोडं चिमूटभर मूठभर वाटी चमचा फोडणी मीठ तिखट हळद जिरे मोहरी हिंग कढीपत्ता कोथिंबीर आलं लसूण
हिरवी-मिरची चिंच गूळ तूप दही पोहे कुकर शिट्टी इतकं असं
"""

KN = """
ಸ್ವಲ್ಪ ಚಿಟಿಕೆ ಹಿಡಿ ಬಟ್ಟಲು ಚಮಚ ಒಗ್ಗರಣೆ ಉಪ್ಪು ಖಾರ ಅರಿಶಿನ ಜೀರಿಗೆ ಸಾಸಿವೆ ಇಂಗು ಕರಿಬೇವು ಕೊತ್ತಂಬರಿ
ಶುಂಠಿ ಬೆಳ್ಳುಳ್ಳಿ ಹುಣಸೆಹಣ್ಣು ಬೆಲ್ಲ ತುಪ್ಪ ಮೊಸರು ಕುಕ್ಕರ್ ಇಷ್ಟು ಹೀಗೆ
"""

BN = """
একটু চিমটি মুঠো বাটি চামচ ফোড়ন নুন লবণ হলুদ জিরে সর্ষে হিং পাঁচফোড়ন আদা রসুন কাঁচা-লঙ্কা
শুকনো-লঙ্কা তেঁতুল গুড় ঘি দই কুকার এতটা এভাবে
"""

GU = """
થોડું ચપટી મુઠ્ઠી વાટકી ચમચી વઘાર મીઠું મરચું હળદર જીરું રાઈ હિંગ કોથમીર આદુ લસણ લીલું-મરચું
આમલી ગોળ ઘી દહીં કુકર આટલું આમ
"""

PA = """
ਥੋੜ੍ਹਾ ਚੁਟਕੀ ਮੁੱਠੀ ਕੌਲੀ ਚਮਚ ਤੜਕਾ ਲੂਣ ਮਿਰਚ ਹਲਦੀ ਜੀਰਾ ਹਿੰਗ ਅਦਰਕ ਲਸਣ ਘਿਓ ਦਹੀਂ ਕੁੱਕਰ ਇੰਨਾ
"""

ML = """
കുറച്ച് നുള്ള് പിടി തവി ഉപ്പ് മുളക് ജീരകം കടുക് കായം കറിവേപ്പില മല്ലിയില ഇഞ്ചി വെളുത്തുള്ളി
പച്ചമുളക് പുളി നെയ്യ് തൈര് തേങ്ങ കുക്കർ
"""

OR = """
ଟିକେ ଚିମୁଟେ ମୁଠାଏ ଚାମଚ ଛୁଙ୍କ ଲୁଣ ଲଙ୍କା ହଳଦୀ ଜିରା ସୋରିଷ ହେଙ୍ଗୁ ଅଦା ରସୁଣ ଘିଅ ଦହି କୁକର
"""

VOCAB = {"en-IN": EN, "hi-IN": HI, "te-IN": TE, "ta-IN": TA, "mr-IN": MR, "kn-IN": KN,
         "bn-IN": BN, "gu-IN": GU, "pa-IN": PA, "ml-IN": ML, "or-IN": OR}


def phrases(code):
    """The unique phrases for one Transcribe language code, in a stable order."""
    import unicodedata
    seen, out = set(), []
    for w in VOCAB.get(code, "").split():
        w = unicodedata.normalize("NFC", w).replace("\u200c", "").replace("\u200d", "")
        if w and w not in seen:
            seen.add(w); out.append(w)
    return out
