import { toSimplifiedZh } from "./event-zh";
import { alignAnalysisNames } from "./history-side";
import { ballerLeagueLabel, canonicalLeagueLabel } from "./league-labels";
import { polishLeagueName } from "./league-polish";
import { playerNameZh } from "./player-zh";
import { teamNameZh } from "./teams-zh";
import type { MatchAnalysis } from "./types";

const TEAM_ZH_RAW: Record<string, string> = {

  // v2.8.31: P1-2 mistranslations, leftover English, and 13-pair localization
  "cambridge city": "剑桥城",
  "cambridge city fc": "剑桥城",
  "9 athletic": "9号竞技",
  "9 athletic fc": "9号竞技",
  "ask kouritenga": "库里滕加",
  "ask kourittenga": "库里滕加",
  "trethomas bluebirds": "特雷托马斯蓝鸟",
  "trethomas bluebirds afc": "特雷托马斯蓝鸟",
  "hapoel aliya kfar saba": "卡法萨巴阿利亚夏普尔",
  "dai hoc van hien": "文贤大学",
  "van hien university": "文贤大学",
  "phu tho": "富寿",
  "phu tho fc": "富寿",
  "xuan thien phu tho": "富寿",
  "dubai united": "迪拜联",
  "singida black stars": "辛基达黑星",
  "real madrid castilla": "皇马卡斯蒂亚",
  "carshalton athletic": "卡斯汉顿",
  "carshalton ath": "卡斯汉顿",
  "nuneaton town": "纳尼顿镇",
  "nuneaton borough": "纳尼顿镇",
  "digenis morphou": "莫尔富迪根尼斯",
  // v2.8.30: Tanzanian aliases + full Saturday board English/half-English cleanup
  "dodoma": "多多马城",
  "dodoma fc": "多多马城",
  "dodoma jiji": "多多马城",
  "dodoma jiji fc": "多多马城",
  "kitayosce": "塔博拉联",
  "kitayosce fc": "塔博拉联",
  "tabora united": "塔博拉联",
  "tabora united fc": "塔博拉联",
  "tra united": "塔博拉联",
  "tra united fc": "塔博拉联",
  "ha noi t&t": "河内",
  "hanoi t&t": "河内",
  "cr temouchent": "泰穆尚特",
  "irb sidi m'hamed benali": "西迪穆罕默德本阿里",
  "irb sidi mhamed benali": "西迪穆罕默德本阿里",
  "rcg oran": "奥兰竞技",
  "usm annaba": "安纳巴联",
  "us boukhadra": "布海德拉",
  "mc ouled yaich": "奥莱德亚伊什",
  "usm blida": "布利达联",
  "rahmatgonj mfs": "拉赫马特冈杰",
  "cea setif": "塞蒂夫",
  "mc oran": "奥兰",
  "js saoura": "萨乌拉",
  "cs constantine": "康斯坦丁",
  "america sp": "圣保罗美洲",
  "athletic club mg": "米纳斯竞技",
  "digenis akritas morphou": "莫尔富迪根尼斯",
  "digenis akritas morphou fc": "莫尔富迪根尼斯",
  "apea akrotiri": "阿克罗蒂里",
  "aep polemidion": "波米迪翁",
  "emirates club rak": "酋长俱乐部",
  "mb rouissat": "鲁伊萨特",
  "napsa stars": "纳普萨之星",
  "ura": "乌干达税务局",
  "ura fc": "乌干达税务局",
  "updf": "乌干达国防军",
  "updf fc": "乌干达国防军",
  "es metlaoui": "迈特莱维",
  "torres": "托雷斯",
  "sef torres": "托雷斯",
  "cpd llanuwchllyn": "拉努赫林",
  "bangor 1876": "班戈1876",
  "bangor 1876 fc": "班戈1876",
  "stade marocain du rabat": "拉巴特体育场",
  "us yacoub el mansour": "雅库布曼苏尔",
  "1874 northwich": "1874诺斯维奇",
  "sd torina": "托里纳",
  "jca": "阿戈埃青年",
  "asc kara": "卡拉体育",
  "isca": "阿比让体院",
  "as dakar sacre coeur": "达喀尔圣心",
  "asc jaraaf": "贾拉夫",
  "js massira": "马西拉青年",
  "hapoel nir ramat hasharon": "拉马特沙龙夏普尔",
  "decisao": "德西绍",
  "queen's park cc": "女王公园板球",
  "queen’s park cc": "女王公园板球",
  "aa francana": "弗兰卡纳",
  "uniao to": "托坎廷斯联",
  "uniao ac to": "托坎廷斯联",
  "rodez aveyron football": "罗德兹",
  "perak fa": "霹雳",
  "aak unisel": "雪兰莪大学",
  "aak unisel fc": "雪兰莪大学",
  "kelantan wts": "吉兰丹联",
  "kelantan wts fc": "吉兰丹联",
  "usm fc": "马来西亚理科大学",

  "crewe alexandra": "克鲁",
  crewe: "克鲁",
  "briton ferry": "布里顿费里",
  "briton ferry llansawel": "布里顿费里",
  leamington: "利明顿",
  "leamington fc": "利明顿",
  "the new saints": "新圣徒",
  tns: "新圣徒",
  "the new saints fc": "新圣徒",
  stevenage: "斯蒂文尼奇",
  "stevenage fc": "斯蒂文尼奇",
  "airbus uk broughton": "空客",
  "airbus uk": "空客",
  "western sydney wanderers": "西悉尼流浪者",
  "western sydney wanderers fc": "西悉尼流浪者",
  "wellington phoenix": "惠灵顿凤凰",
  "wellington phoenix fc": "惠灵顿凤凰",
  "wellington phoenix w": "惠灵顿凤凰",
  "wellington phoenix fc w": "惠灵顿凤凰",
  "newcastle jets": "纽卡斯尔喷气机",
  "newcastle united jets": "纽卡斯尔喷气机",
  "newcastle jets fc": "纽卡斯尔喷气机",
  "brisbane roar": "布里斯班狮吼",
  "brisbane roar fc": "布里斯班狮吼",
  "perth glory": "珀斯光荣",
  "perth glory fc": "珀斯光荣",
  "melbourne victory": "墨尔本胜利",
  "melbourne victory fc": "墨尔本胜利",
  "sydney fc": "悉尼FC",
  "macarthur": "麦克阿瑟",
  "macarthur fc": "麦克阿瑟",
  "western united": "西部联",
  "western united fc": "西部联",
  "prachuap fc": "巴蜀",
  prachuap: "巴蜀",
  "persijap jepara": "杰帕拉",
  "psm makassar": "望加锡",
  "ho chi minh city fc": "胡志明市",
  "ho chi minh city": "胡志明市",
  "cong an hcmc": "胡志明市",
  "havant and w": "哈文特沃特卢维尔",
  "havant waterlooville": "哈文特沃特卢维尔",
  "havant & waterlooville": "哈文特沃特卢维尔",
  "cambrian united": "卡姆比里安",
  "cambrian clydach": "卡姆比里安",
  "cambrian & clydach": "卡姆比里安",
  "cardiff mu": "卡迪夫都会大学",
  "cardiff met university": "卡迪夫都会大学",
  "dong nai city": "同奈",
  "binh phuoc": "平福",
  "south united": "南联",
  japan: "日本",
  uzbekistan: "乌兹别克斯坦",
  "chiangrai united": "清莱联",
  "rayong fc": "罗勇",
  "far rabat": "拉巴特皇家武装",
  "taichung cherry blossoms": "台中樱花",
  "taichung cherry blossoms fc": "台中樱花",
  "taipei xiongzan": "台北熊赞",
  "taipei xiong zan": "台北熊赞",
  "taipei braves": "台北熊赞",
  valkyrie: "瓦尔基里",
  "valkyrie fc": "瓦尔基里",
  "ac taipei": "台北",
  "taipei": "台北",
  mumbai: "孟买",
  thunderbolts: "雷霆",
  "mumbai port trust": "孟买港务局",
  "mumbai thunderbolts": "孟买雷霆",
  cfci: "孟买CFCI",
  "cr belouizdad u20": "贝鲁伊兹达德",
  "aso chlef": "ASO谢里夫",
  "rc arba": "RC阿尔巴",
  "rc arbaa": "RC阿尔巴",
  "al ain": "艾因",
  "al-ain": "艾因",
  ain: "艾因",
  ajman: "阿治曼",
  "kagera sugar": "喀格拉制糖",
  "pamba sc": "帕姆巴",
  pamba: "帕姆巴",
  hualian: "花莲",
  "hualien": "花莲",
  "kaohsiung attackers": "高雄进攻",
  "hang yuan": "航源",
  "hang yuan fc": "航源",
  "taichung blue whale": "台中蓝鲸",
  "taichung bluewhale": "台中蓝鲸",
  "new taipei hang yuan": "航源",
  "peshmerga sulaymaniya": "苏莱曼尼亚佩什梅加",
  "peshmerga sulaymaniya sc": "苏莱曼尼亚佩什梅加",
  "al-hashd al-shaabi": "人民动员",
  "al-hashd al-shaabi sc": "人民动员",
  "al ramadi": "拉马迪",
  "al ramadi sc": "拉马迪",
  "kadhimiya": "卡迪米亚",
  "kadhimiya sc": "卡迪米亚",
  "mumbai customs": "孟买海关",
  "icl mumbai": "孟买板球",
  "rayong": "罗勇",
  "rayong fc u21": "罗勇U21",
  "bangkok united": "曼谷联",
  "bangkok united u21": "曼谷联U21",
  "paok salonika u19": "塞萨洛尼基U19",
  "paok salonika": "塞萨洛尼基",
  "ae kifisias u19": "基菲西亚U19",
  "ae kifisias": "基菲西亚",
  paok: "塞萨洛尼基",
  hk: "香港",
  "wydad casablanca": "维达德",
  "wydad ac": "维达德",
  "wac casablanca": "维达德",
  wac: "维达德",
  wydad: "维达德",
  "raja casablanca": "拉贾卡萨布兰卡",
  "raja ca": "拉贾卡萨布兰卡",
  "el dakhleya": "达赫利亚",
  "el daklyeh": "达赫利亚",
  "el dakhleya sc": "达赫利亚",
  "kf tirana": "地拉那",
  "mc alger": "阿尔及尔穆鲁迪耶",
  "usm alger": "阿尔及尔麦地那",
  "hapoel galil elyon": "上加利利夏普尔",
  "hapoel galil": "上加利利夏普尔",
  wolverhampton: "狼队",
  wolves: "狼队",
  "na hussein dey": "侯赛因戴",
  "tt tt ii ninh binh": "宁平二队",
  "ninh binh": "宁平",
  "real sociedad ii": "皇家社会II队",
  "real sociedad b": "皇家社会B队",
  "juventus turin": "尤文图斯",
  "inter milano": "国际米兰",
  "tay ninh": "西宁",
  "dong nai": "同奈",
  "bac ninh": "北宁",
  "daegu pegasus": "大邱飞马",
  "changwon lg sakers": "昌原猎隼",
  "ningbo rockets": "宁波町渥",
  "sydney kings": "悉尼国王",
  "illawarra hawks": "伊拉瓦拉老鹰",
  "tasmania jackjumpers": "塔斯马尼亚跳蚁",
  "south east melbourne phoenix": "东南墨尔本凤凰",
  "link tochigi brex": "宇都宫皇者",
  "utsunomiya brex": "宇都宫皇者",
  "gunma crane thunders": "群马雷鹤",
  "shinshu brave warriors": "信州勇士",
  "akita northern happinets": "秋田北部喜悦",
  "nagasaki velca": "长崎维尔卡",
  "sendai 89ers": "仙台89人",
  "ibaraki robots": "茨城机器人",
  "zalgiris kaunas": "考纳斯萨尔基里斯",
  "bc dubai": "迪拜BC",
  "czarni slupsk": "斯武普斯克恰尔尼",
  "cr belouizdad": "贝鲁伊兹达德",
  uxbridge: "阿克斯布里奇",
  kortrijk: "科特赖克",
  "kv kortrijk": "科特赖克",
  "bristol rovers": "布里斯托尔流浪",
  "saga ballooners": "佐贺气球人",
  "altiri chiba": "千叶阿尔提里",
  "pittsburgh panthers": "匹兹堡黑豹",
  "louisville cardinals": "路易斯维尔红雀",
  "widad temara": "特马拉维达德",
  "wydad temara": "特马拉维达德",
  "rs berkane": "贝尔卡内",
  "rsb berkane": "贝尔卡内",
  "avenir de la marsa": "马尔萨",
  "es hammam sousse": "哈马姆苏斯",
  "es hamam sousse": "哈马姆苏斯",
  borneo: "婆罗洲",
  "borneo fc": "婆罗洲",
  "borneo samarinda": "婆罗洲",
  "borneo fc samarinda": "婆罗洲",
  博尔内奥: "婆罗洲",
  "el qanah": "阿尔卡纳",
  "al qanah": "阿尔卡纳",
  qanah: "阿尔卡纳",
  "olympic el qanah": "阿尔卡纳",
  "olympic el qanah fc": "阿尔卡纳",
  卡纳夫: "阿尔卡纳",
  petrojet: "彼特捷德",
  佩特洛捷特: "彼特捷德",
  "arema fc": "阿雷马",
  arema: "阿雷马",
  "zed fc": "泽德FC",
  "ceramica cleopatra": "克莱奥帕特拉陶瓷",
  "maghreb as de fes": "非斯马格里布",
  "maghreb fes": "非斯马格里布",
  "mas fes": "非斯马格里布",
  "lamphun warrior": "南奔勇士",
  "corum fk": "乔鲁姆",
  corum: "乔鲁姆",
  "hapoel jerusalem fc": "耶路撒冷夏普尔",
  "hapoel jerusalem": "耶路撒冷夏普尔",
  "maccabi bney reine": "雷内马卡比",
  "maccabi bnei reineh": "雷内马卡比",
  "maccabi bnei reine": "雷内马卡比",
  "kheybar khorramabad": "霍拉马巴德海巴尔",
  "kheybar khorramabad fc": "霍拉马巴德海巴尔",
  "shams azar qazvin": "加兹温沙姆斯阿扎尔",
  "chador malu yazd": "亚兹德查多马卢",
  "chadormalu yazd": "亚兹德查多马卢",
  "chadormalu": "亚兹德查多马卢",
  "khor fakkan club": "豪尔费坎",
  "khor fakkan": "豪尔费坎",
  "auckland fc": "奥克兰FC",
  "auckland": "奥克兰",
  "raal la louviere": "拉卢维耶尔",
  "raal la louvière": "拉卢维耶尔",
  "sk beveren": "贝弗伦",
  "beveren": "贝弗伦",
  "waasland-beveren": "贝弗伦",
  "waasland beveren": "贝弗伦",
  "oh leuven": "旧海弗莱鲁汶",
  "oud-heverlee leuven": "旧海弗莱鲁汶",
  "kvc westerlo": "韦斯特洛",
  westerlo: "韦斯特洛",
  "royal charleroi sc": "皇家沙勒罗瓦",
  "sporting charleroi": "皇家沙勒罗瓦",
  "union st.-gilloise": "圣吉罗斯联合",
  "union st.gilloise": "圣吉罗斯联合",
  "milton keynes dons": "米尔顿凯恩斯",
  "mk dons": "米尔顿凯恩斯",
  "wolverhampton wanderers": "狼队",
  "national bank of egypt sc": "埃及国民银行",
  "national bank of egypt": "埃及国民银行",
  "national bank": "埃及国民银行",
  "al-riffa sc": "阿尔里法",
  "al riffa sc": "阿尔里法",
  "al-riffa": "阿尔里法",
  "al riffa": "阿尔里法",
  "blackburn rovers": "布莱克本",
  "blackburn": "布莱克本",
  tottenham: "热刺",
  "tottenham hotspur": "热刺",
  qpr: "女王公园巡游者",
  "queens park rangers": "女王公园巡游者",
  "cercle brugge": "色格拉布鲁日",
  "cercle brugge ksv": "色格拉布鲁日",
  "shenavar sazi qeshm": "格什姆造船",
  "shenavarsazi qeshm": "格什姆造船",
  "ario eslamshahr": "埃斯拉姆沙赫尔阿廖",
  "ario islamshahr": "埃斯拉姆沙赫尔阿廖",
  "pharco fc": "法尔科",
  pharco: "法尔科",
  "la viena fc": "拉维耶纳",
  "la viena": "拉维耶纳",
  "telecom egypt": "埃及电信",
  "telecom egypt sc": "埃及电信",
  "telecom egypt fc": "埃及电信",
  "al talaba": "塔拉巴",
  "al naft": "纳夫特",
  "al naft sc": "纳夫特",
  "al minaa": "米纳",
  "al karma": "卡尔马",
  "al kahraba": "卡赫拉巴",
  "al kahrabaa": "卡赫拉巴",
  karbalaa: "卡尔巴拉",
  "karbalaa fc": "卡尔巴拉",
  "sak football": "萨克",
  "yasa": "亚萨",
  "usfas": "乌斯法斯",
  "persija jakarta": "佩西加雅加达",
  "dewa united": "迪瓦联",
  "dewa united fc": "迪瓦联",
  "yamanashi gakuin university": "山梨学院大学",
  "yamanashi gakuin": "山梨学院大学",
  "waseda university": "早稻田大学",
  waseda: "早稻田大学",
  "nippon sport science university": "日本体育大学",
  "otemon gakuin university": "追手门学院大学",
  "otemon gakuin": "追手门学院大学",
  cartagines: "卡尔塔吉尼斯",
  "c s cartagines": "卡尔塔吉尼斯",
  "cs cartagines": "卡尔塔吉尼斯",
  saprissa: "萨普里萨",
  "deportivo saprissa": "萨普里萨",
  "dep saprissa": "萨普里萨",
  dundee: "邓迪",
  "dundee fc": "邓迪",
  "dundee united": "邓迪联",
  "dundee utd": "邓迪联",
  hearts: "中途岛之心",
  "heart of midlothian": "中途岛之心",
  "st johnstone": "圣约翰斯顿",
  "st. johnstone": "圣约翰斯顿",
  "st mirren": "圣美伦",
  "st. mirren": "圣美伦",
  hibernian: "希伯尼",
  kilmarnock: "基马诺克",
  falkirk: "福尔柯克",
  aberdeen: "阿伯丁",
  motherwell: "马瑟韦尔",
  celtic: "凯尔特人",
  alajuelense: "阿拉捷伦瑟",
  "ld alajuelense": "阿拉捷伦瑟",
  "central coast mariners": "中央海岸水手",
  "central coast mariners w": "中央海岸水手",
  "central coast": "中央海岸水手",
  "melbourne city": "墨尔本城",
  "melbourne city fc": "墨尔本城",
  "melbourne city w": "墨尔本城",
  "melbourne victory w": "墨尔本胜利",
  "adelaide united w": "阿德莱德联",
  "sydney fc w": "悉尼FC",
  "brisbane roar w": "布里斯班狮吼",
  "perth glory w": "珀斯光荣",
  "newcastle jets w": "纽卡斯尔喷气机",
  "western sydney wanderers w": "西悉尼流浪者",
  "canberra united w": "坎培拉联",
  "amazones c5": "亚马逊C5",
  "as douanes nouakchott": "努瓦克肖特海关",
  "douanes nouakchott": "努瓦克肖特海关",
  "ammanford afc": "阿曼福德",
  ammanford: "阿曼福德",
  "beitar kfar saba": "贝塔尔卡法萨巴",
  "beitar kfar saba shlomi": "贝塔尔卡法萨巴",
  "etoile filante ouagadougou": "瓦加杜古流星",
  "etoile filante": "瓦加杜古流星",
  "leopard st camille": "圣卡米尔豹",
  "leopard saint camille": "圣卡米尔豹",
  "ms hapoel lod": "洛德工人",
  "hapoel lod": "洛德工人",
  "ms jerusalem": "耶路撒冷体育",
  "ms shikun hamizrah": "希昆哈米兹拉",
  "shikun hamizrah": "希昆哈米兹拉",
  "maccabi amishav petah tikva": "佩塔提克瓦阿米沙夫",
  "amishav petah tikva": "佩塔提克瓦阿米沙夫",
  "maccabi nujeidat ahmed": "努杰达特马卡比",
  "maccabi nujeidat": "努杰达特马卡比",
  "ayutthaya pk fc": "大城PK",
  "ayutthaya pk": "大城PK",
  "homosha shenga": "霍莫沙申加",
  "asc tevragh zeine": "特夫拉格泽纳",
  "tevragh zeine": "特夫拉格泽纳",
  "nouakchott academie": "努瓦克肖特学院",
  "al-ittihad jeddah": "伊蒂哈德",
  "al ittihad jeddah": "伊蒂哈德",
  "al taawoun": "塔阿维恩",
  "al-taawoun": "塔阿维恩",
  "al taawon buraidah": "塔阿维恩",
  "al taawoun buraidah": "塔阿维恩",
  "nouakchott academy": "努瓦克肖特学院",
  "academie nouakchott": "努瓦克肖特学院",
  "kashiwa reysol": "柏雷素尔",
  kashiwa: "柏雷素尔",
  "gamba osaka": "大阪飞脚",
  "adelaide united": "阿德莱德联",
  "mekelle 70 enderta": "默克莱",
  "mekelle 70 enderta fc": "默克莱",
  "mekelle70enderta": "默克莱",
  chaves: "查韦斯",
  "gd chaves": "查韦斯",
  "kelantan red warrior": "吉兰丹红勇士",
  "kelantan red warriors": "吉兰丹红勇士",
  "as kigali": "基加利",
  "etoile de l'est": "东方之星",
  "etoile de lest": "东方之星",
  "etoile de l est": "东方之星",
  "perak ii": "霹雳二队",
  "perak 2": "霹雳二队",
  "customs united": "海关联合",
  ascoli: "阿斯科利",
  "ascoli calcio": "阿斯科利",
  mantova: "曼托瓦",
  "mantova 1911": "曼托瓦",
  avs: "阿维什镇",
  "avs futebol sad": "阿维什镇",
  "avs futebol": "阿维什镇",
  "fc porto b": "波尔图B队",
  "porto b": "波尔图B队",
  "kuching city fc": "古晋城",
  "kuching city": "古晋城",
  "kuching fa": "古晋FA",
  "pulau pinang": "槟城",
  "pulau pinang fc": "槟城",
  penang: "槟城",
  "penang fc": "槟城",
  "penang fa": "槟城",
  melaka: "马六甲",
  "melaka fc": "马六甲",
  imigresen: "移民局FC",
  "imigresen fc": "移民局FC",
  "western sydney": "西悉尼流浪者",
  "western sydney wanderers fc w": "西悉尼流浪者",
  "canberra united": "坎培拉联",
  "canberra utd": "坎培拉联",
  "canberra united fc": "坎培拉联",
  "montego bay united": "蒙特哥湾联",
  "montego bay united fc": "蒙特哥湾联",
  "montego bay utd": "蒙特哥湾联",
  "montego bay": "蒙特哥湾联",
  "ha noi t t": "河内T&T",
  "ha noi tt": "河内T&T",
  "hanoi t t": "河内T&T",
  "hanoi tt": "河内T&T",
  "khanh hoa": "庆和",
  "cong an ha noi": "河内公安",
  "cong an hanoi": "河内公安",
  viettel: "维特尔",
  "viettel fc": "维特尔",
  "ha tinh": "河静",
  "dak lak": "多乐",
  "thanh hoa": "清化",
  "cong an tp hcm": "胡志明市公安",
  "cong an ho chi minh city": "胡志明市公安",
  "reserve bank of india": "印度储备银行",
  "iron born": "艾恩博恩",
  "united sc": "联合体育",
  "adamas united sa": "阿达马斯联",
  "adamas united": "阿达马斯联",
  "bidhannagar msa": "比丹纳加尔",
  "sports odisha": "奥里萨体育",
  cisf: "中央工业安全部队",
  shatin: "沙田",
  "eastern football team": "东方",
  "eastern sc": "东方",
  "eastern aa": "东方",
  "eastern sports club": "东方",
  "eastern long lions": "东方",
  "eastern": "东方",
  "eastern district": "东区",
  "tai po": "大埔",
  "wofoo tai po": "大埔",
  "tai po fc": "大埔",
  "north district": "北区",
  "golik north district": "北区",
  "crownity north district": "北区",
  "kitchee": "杰志",
  "kitchee sc": "杰志",
  "lee man": "理文",
  "lee man fc": "理文",
  "lee man warriors": "理文",
  "southern": "南区",
  "kwoon chung southern": "南区",
  "southern district fc": "南区",
  "kowloon city": "九龙城",
  "kowloon city district": "九龙城",
  "sham shui po": "深水埗",
  "sham shui po sa": "深水埗",
  "hk rangers": "香港流浪",
  "hong kong rangers": "香港流浪",
  "bc rangers": "香港流浪",
  "biu chun rangers": "香港流浪",
  "tung sing": "东昇",
  "tung sing fc": "东昇",
  "hkfc": "香港足球会",
  "hong kong football club": "香港足球会",
  "resources capital": "晋峰",
  "hk u23": "香港U23",
  "hong kong u23": "香港U23",
  "south china": "南华",
  "south china aa": "南华",
  "happy valley": "愉园",
  "pen-y-bont": "佩尼邦",
  "pen-y-bont fc": "佩尼邦",
  "penybont": "佩尼邦",
  "penybont fc": "佩尼邦",
  "haverfordwest": "哈弗福德韦斯特",
  "haverfordwest county": "哈弗福德韦斯特",
  "hapoel ironi karmiel": "卡梅尔工人",
  "hapoel tirat karmel": "提拉特卡梅尔工人",
  "al malaab el libby": "利比亚体育场",
  "al batnan": "巴特南",
  "al-mu'aidar": "穆艾德尔",
  "al muaidar": "穆艾德尔",
  "muaither": "穆艾德尔",
  "muaither sc": "穆艾德尔",
  "al karamah": "卡拉马",
  "al entesar club": "恩提萨尔",
  "al entesar": "恩提萨尔",
  "al shaqab": "沙卡布",
  "al suqoor": "内奥姆",
  "al-suqoor": "内奥姆",
  "al suqoor club": "内奥姆",
  "suqoor": "内奥姆",
  "neom sc": "内奥姆",
  "neom sports club": "内奥姆",
  "neom": "内奥姆",
  "maccabi neve shaanan eldad": "内夫沙南马卡比",
  "maccabi neve shaanan": "内夫沙南马卡比",
  "hapoel ironi baqa al gharbiyye": "巴卡加尔比耶工人",
  "hapoel baqa al gharbiyye": "巴卡加尔比耶工人",
  "ironi baqa al gharbiyye": "巴卡加尔比耶工人",
  "madaris al khader": "哈德尔学校",
  "madaris al khader u20": "哈德尔学校 U20",
  "hawassa city fc": "阿瓦萨城",
  "hawassa city": "阿瓦萨城",
  "chattogram city fc": "吉大港城",
  "chattogram city": "吉大港城",
  "asia lion fc": "亚洲雄狮",
  "royal dagon fc": "皇家达贡",
  "enjoy brother fc": "兄弟同乐",
  "rc relizane": "雷利扎内",
  "rc relizane u20": "雷利扎内 U20",
  "scm oran": "瓦赫兰",
  "scm oran u20": "瓦赫兰 U20",
  "paradou ac": "帕拉杜",
  "paradou ac u20": "帕拉杜 U20",
  "bsb batna": "巴特纳",
  "bsb batna u20": "巴特纳 U20",
  "ethiopian insurance": "埃塞保险",
  "al wasl": "艾华斯尔",
  "al wasl sc": "艾华斯尔",
  wasl: "艾华斯尔",
  baniyas: "巴尼亚斯",
  "baniyas sc": "巴尼亚斯",
  "al jazira": "杰济拉",
  jazira: "杰济拉",
  "al dhaid": "扎伊德",
  dhaid: "扎伊德",
  "emirates club": "阿联酋俱乐部",
  "al fujairah": "富查伊拉",
  fujairah: "富查伊拉",
  "shabab al ahli dubai": "迪拜阿赫利",
  "shabab al ahli": "迪拜阿赫利",
  "al urooba": "乌鲁巴",
  urooba: "乌鲁巴",
  "mount pleasant": "芒特普莱曾特",
  "mount pleasant fa": "芒特普莱曾特",
  "al kharaitiyat": "哈瑞提亚特",
  kharaitiyat: "哈瑞提亚特",
  "al bidda": "比达",
  bidda: "比达",
  "al ula": "欧拉",
  "al anwar": "安瓦尔",
  "al okhdood": "奥克杜德",
  okhdood: "奥克杜德",
  tijuana: "蒂华纳",
  "club atletico morelia": "莫雷利亚",
  morelia: "莫雷利亚",
  "generation foot": "世代足球",
  "east end lions": "东区雄狮",
  "shooting stars": "射击之星",
  "ikorodu city": "伊科罗杜城",
  kidderminster: "基德明斯特",
  dulwich: "杜尔维奇",
  "hastings united": "黑斯廷斯联",
  "jersey bulls": "泽西公牛",
  "harborough town": "哈伯勒镇",
  "sc kiyovu": "基约武",
  kiyovu: "基约武",
  "difaa hassani d el jadida": "杰迪代防御",
  "difaa hassani el jadida": "杰迪代防御",
  "difaa el jadida": "杰迪代防御",
  dhj: "杰迪代防御",
  迪法埃尔贾迪达: "杰迪代防御",
  "police fc tt": "特立尼达警察",
  "police tt": "特立尼达警察",
  警察fctt: "特立尼达警察",
  "警察fc tt": "特立尼达警察",
  "wembley wanderers": "温布利流浪者",
  "wembley rangers": "温布利流浪者",
  "wembley rangers vi": "温布利流浪者",
  韦姆布莱流浪者维: "温布利流浪者",
  "diamond rock": "钻石岩",
  "diamond rock fa": "钻石岩",
  "the diamond rock fa": "钻石岩",
  迪亚莫恩德罗克克法: "钻石岩",
  "nec fc bugolobi": "布戈洛比NEC",
  "nec bugolobi": "布戈洛比NEC",
  "al nassr": "利雅得胜利",
  "al nassr riyadh": "利雅得胜利",
  "nassr riyadh": "利雅得胜利",
  "al nasr dubai": "迪拜胜利",
  "dubai al nasr": "迪拜胜利",
  "al nasr sc dubai": "迪拜胜利",
  "al hilal": "利雅得新月",
  "al hilal riyadh": "利雅得新月",
  "delta united": "三角洲联",
  "al nasr cairo": "开罗纳萨",
  "carnbee mt pleasant": "卡恩比山",
  "carnbee mt pleasant fc": "卡恩比山",
  "1976 phoenix": "1976凤凰",
  "1976 fc phoenix": "1976凤凰",
  "van xuan dan phuong": "万春丹凤",
  "van xuan dan phuong u19": "万春丹凤",
  瓦恩乌安丹普胡翁: "万春丹凤",
  "victoria utd limbe": "维多利亚联林贝",
  "victoria united limbe": "维多利亚联林贝",
  "victoria utd": "维多利亚联林贝",
  维克托里阿乌特德利姆贝: "维多利亚联林贝",
  "pwd de bamenda": "PWD巴门达",
  "pwd bamenda": "巴门达工程",
  "pwd de巴门达": "PWD巴门达",
  "maccabi ironi ashdod": "阿什杜德马卡比",
  马克卡比伊罗尼阿斯赫多德: "阿什杜德马卡比",
  "kf egnatia": "埃格纳蒂亚",
  egnatia: "埃格纳蒂亚",
  罗戈日内艾格纳提亚: "埃格纳蒂亚",
  "nifas silk lafto sub city": "尼法斯丝绸拉夫托副城",
  "nifas silk lafto": "尼法斯丝绸拉夫托副城",
  plymouth: "普利茅斯",
  "plymouth argyle": "普利茅斯",
  "plymouth argyle fc": "普利茅斯",
  普利茅夫: "普利茅斯",
  "al musannah": "阿尔穆萨纳",
  "al-musannah": "阿尔穆萨纳",
  "al msnaa": "阿尔穆萨纳",
  "al-msnaa": "阿尔穆萨纳",
  "ai musannah": "阿尔穆萨纳",
  "ai穆桑纳": "阿尔穆萨纳",
  tlemcen: "特莱姆森",
  "wa tlemcen": "特莱姆森",
  特萊姆森: "特莱姆森",
  "mes shahr-e babak": "梅斯沙赫尔巴巴克",
  "mes shahr e babak": "梅斯沙赫尔巴巴克",
  "mes kerman": "梅斯沙赫尔巴巴克",
  mes沙赫尔巴巴克: "梅斯沙赫尔巴巴克",
  sharjah: "沙迦",
  "sharjah scc": "沙迦",
  "sharjah cultural club": "沙迦",
  "沙迦 scc": "沙迦",
  "沙迦scc": "沙迦",
  尼法斯希尔克拉弗托下城: "尼法斯丝绸拉夫托副城",
  "afad djekanou": "德耶卡努",
  "academie de foot amadou diallo": "德耶卡努",
  "academie de football amadou diallo": "德耶卡努",
  阿法德德杰坎乌: "德耶卡努",
  "fc mouna": "穆纳阿库普",
  "mouna fc": "穆纳阿库普",
  "fc mouna d akoupe": "穆纳阿库普",
  "mouna d akoupe": "穆纳阿库普",
  莫温阿: "穆纳阿库普",
  穆纳: "穆纳阿库普",
  "societe omnisports de l armee": "皇家军队",
  "societe omnisport de l armee": "皇家军队",
  "so armee": "皇家军队",
  索西埃特奥姆尼斯波尔特斯拉尔梅埃: "皇家军队",
  "zoman fc": "佐曼",
  zoman: "佐曼",
  "mumbai soccer prodigies": "孟买足球神童",
  "mumbai prodigies": "孟买足球神童",
  "bashundhara kings": "巴顺达拉国王",
  bashundhara: "巴顺达拉国王",
  "wa mostaganem": "WA穆斯塔加奈姆",
  "mostaganem wa": "WA穆斯塔加奈姆",
  "hercilio luz": "埃西利奥卢斯",
  "hercilio luz fc": "埃西利奥卢斯",
  "mcb oued sly": "MCB韦德西利",
  "orb oued fodda": "ORB韦德福达",
  "wb meftah": "WB梅夫塔",
  "pwd sports club": "PWD体育",
  "pwd sports": "PWD体育",
  "es ben aknoun": "本阿克农",
  "ben aknoun": "本阿克农",
  kcca: "坎帕拉议会",
  "kcca fc": "坎帕拉议会",
  "gc mascara": "马斯卡拉",
  "jsm tiaret": "蒂亚雷特",
  "nrb teleghma": "特莱格马",
  "cr beni thour": "贝尼图尔",
  "beni thour": "贝尼图尔",
  "operario ms": "奥佩拉里奥MS",
  "as camberene": "坎贝伦",
  "as nordia jerusalem": "耶路撒冷诺迪亚",
  "nordia jerusalem": "耶路撒冷诺迪亚",
  "skaf khemis miliana": "海米斯米利亚纳",
  "khemis miliana": "海米斯米利亚纳",
  "js omrane": "奥姆兰",
  asa: "阿拉皮拉卡",
  "america se": "塞尔希培美洲",
  crac: "卡塔拉诺",
  csa: "阿拉戈斯体育",
  "campinense pb": "坎皮嫩塞",
  campinense: "坎皮嫩塞",
  "democrata sl": "七湖民主",
  "sao luiz rs": "南大河圣路易斯",
  "sao luiz": "南大河圣路易斯",
  "ud leiria": "莱里亚",
  "broadbridge heath": "布罗德布里奇希思",
  "as otoho d oyo": "奥托贺",
  "as otoho": "奥托贺",
  otoho: "奥托贺",
  "asd fratres perignano 2019": "弗拉特雷斯佩里尼亚诺",
  "fratres perignano": "弗拉特雷斯佩里尼亚诺",
  "asd pietrasanta": "彼得拉桑塔",
  pietrasanta: "彼得拉桑塔",
  "alta hirpinia sport": "上伊尔皮尼亚",
  "alta hirpinia": "上伊尔皮尼亚",
  rcaf: "柬埔寨皇家武装部队",
  "as zam": "扎姆",
  "iaa sc": "坦桑尼亚伊阿",
  iaa: "坦桑尼亚伊阿",
  iape: "伊阿佩",
  "kmc fc": "坦桑尼亚KMC",
  kmc: "坦桑尼亚KMC",
  pvf: "越南足球学院",
  "pvf vietnam": "越南足球学院",
  "pvf cand": "越南人民公安",
  "pvf-cand": "越南人民公安",
  rbi: "印度储备银行",
  "shb da nang fc": "岘港",
  "shb da nang": "岘港",
  "tmt fa": "冈比亚TMT",
  tmt: "冈比亚TMT",
  "tthl tdtt gia lai": "嘉莱体育训练中心",
  "usm el harrach": "哈拉奇",
  "usm el-harrach": "哈拉奇",
  "el harrach": "哈拉奇",
  "alexandria petroleum": "亚历山大石油",
  "alex petroleum": "亚历山大石油",
  "mc el bayadh": "贝伊德",
  "es mostaganem": "穆斯塔加奈姆",
  "as khroub": "赫鲁布",
  "jsm skikda": "斯基克达",
  "nrb beni oulbene": "贝尼乌尔本",
  "mo constantine": "君士坦丁",
  "js djijel": "吉杰勒",
  "jrb taghit": "塔吉特",
  "js azazga": "阿扎兹加",
  "bul fc": "BUL",
  "ain scc b u19": "艾因B U19",
  "ain scc b": "艾因B",
  "ras al khaimah": "哈伊马角",
  hatta: "哈塔",
  "hatta dubai": "哈塔",
  "hatta club": "哈塔",
  "hatta sc": "哈塔",
  "al wahda": "阿尔瓦赫达",
  "al-wahda": "阿尔瓦赫达",
  "al wahda abu dhabi": "阿尔瓦赫达",
  "al wahda sc": "阿尔瓦赫达",
  "al wahda fc": "阿尔瓦赫达",
  "as douanes": "海关",
  "js el biar": "比亚尔",
  "al萨法": "萨法",
  "al safa": "萨法",
  "塔伊夫weg": "塔伊夫",
  "taif weg": "塔伊夫",
  "grimsby town": "格林斯比",
  grimsby: "格林斯比",
  "oldham athletic": "奥尔德汉姆",
  oldham: "奥尔德汉姆",
  "istanbulspor as": "伊斯坦布尔体育",
  istanbulspor: "伊斯坦布尔体育",
  "beyoglu yeni carsi": "贝伊奥卢耶尼卡西",
  "beyoglu yeni carsi fk": "贝伊奥卢耶尼卡西",
  "morvant caledonia utd": "莫尔万特喀里多尼亚联",
  "morvant caledonia united": "莫尔万特喀里多尼亚联",
  "queens park cc": "女王公园板球",
  "as armee": "国家军队",
  "as armee nationale": "国家军队",
  "nutifood academy": "纽蒂福足球学院",
  nutifood: "纽蒂福足球学院",
  "moi kompong dewa fc": "内政部磅德瓦",
  "moi kompong dewa": "内政部磅德瓦",
  "moi kampong dewa": "内政部磅德瓦",
  "coffee de madrid sk": "马德里咖啡",
  "coffee de madrid": "马德里咖啡",
  "orange sport fsi": "橙色体育",
  "fact ladies": "法克特女足",
  fact: "法克特",
  "bana nouvelle generation": "巴纳新世代",
  "esm kolea": "科莱阿",
  "asd sanseverinese": "桑塞韦里内塞",
  sanseverinese: "桑塞韦里内塞",
  "pfc terdu": "特尔杜",
  "entebbe uppc": "恩德培印刷",
  "cara brazzaville": "布拉扎维尔",
  "hapoel daliyat al karmel": "达利亚特夏普尔",
  "hapoel daliyat al-karmel": "达利亚特夏普尔",
  "america rn": "纳塔尔美洲",
  "america fc natal rn": "纳塔尔美洲",
  "serra branca ec": "塞拉布兰卡",
  "serra branca": "塞拉布兰卡",
  "asc police": "毛里塔尼亚警察",
  "fus rabat": "拉巴特联盟",
  "desportiva ferroviaria": "铁路体育",
  cse: "阿拉戈斯体育会",
  "al dhafra scc": "迪哈夫拉",
  "al dhafra": "迪哈夫拉",
  "song lam nghe an": "宋兰义安",
  "southern district": "南区",
  "hong kong fc": "港会",
  "correcaminos uat": "塔毛利帕斯走鹃",
  correcaminos: "塔毛利帕斯走鹃",
  "new zealand breakers": "新西兰破坏者",
  "gladiators trier": "特里尔",
  "tbb trier": "特里尔",
  "merrimack warriors": "梅里马克勇士",
  "spartanburg methodist": "斯帕坦堡循道",
  "st elizabeth eagles": "圣伊丽莎白鹰",
  "bryant stratton bobcats": "布莱恩特斯特拉顿山猫",
  "suny esf mighty oaks": "纽约州立环境科学院",
  "lincoln university oaklanders": "林肯大学",
  "texas a m commerce lions": "德州农工商大学",
  "ut rio grande valley vaqueros": "德州大学里奥格兰德河谷",
  "lsu new orleans privateers": "路易斯安那州立大学新奥尔良",
  "cbs ambassadors": "休斯敦圣经研究学院",
  "al karkh": "卡尔赫",
  karkh: "卡尔赫",
  "trefelin bgc": "查福连",
  trefelin: "查福连",
  "kiryat gat sc": "基里亚特加特",
  "kiryat gat": "基里亚特加特",
  "beitar tel aviv holon": "贝塔尔特拉维夫",
  "beitar tel aviv": "贝塔尔特拉维夫",
  "jkt tanzania": "坦桑尼亚国民服务",
  "ajman scc": "阿治曼",
  "al ain scc": "艾因",
  "dhafra scc": "迪哈夫拉",
  "asc gendrim": "根德林",
  gendrim: "根德林",
  "asc snim": "斯尼姆",
  snim: "斯尼姆",
  "ankara keciorengucu": "凯西奥伦古库",
  keciorengucu: "凯西奥伦古库",
  buyukcekmecegucu: "布克切克梅杰",
  "buyukcekmece gucu": "布克切克梅杰",
  "esenler erokspor": "厄洛克士邦",
  erokspor: "厄洛克士邦",
  "kartal bulvarspor": "布尔瓦尔体育",
  bulvarspor: "布尔瓦尔体育",
  "amanat baghdad": "巴格达阿曼纳",
  maleyeit: "玛列亚特",
  "maleyeit kafr el zayiat": "玛列亚特",
  "kafr el zayiat": "玛列亚特",
  maleyat: "玛列亚特",
  "maleyat kafr el zayat": "玛列亚特",
  "maleyat kafr el zayiat": "玛列亚特",
  "kafr el zayat": "玛列亚特",
  "al zawraa": "扎瓦拉",
  "al zawra a": "扎瓦拉",
  zawraa: "扎瓦拉",
  "al jazeera": "杰济拉",
  "al jazeera amman": "杰济拉",
  "el obour": "埃尔奥布尔",
  "el obour sc": "埃尔奥布尔",
  obour: "埃尔奥布尔",
  "al saqer": "阿尔萨克尔",
  "al saqer fc": "阿尔萨克尔",
  saqer: "阿尔萨克尔",
  "al qanater": "加纳特",
  qanater: "加纳特",
  "al baqaa": "巴卡",
  "al baqa a": "巴卡",
  baqaa: "巴卡",
  "shabab al ordon": "约旦青年",
  "shabab al ordun": "约旦青年",
  "maccabi kishronot hadera": "哈德拉马卡比",
  "kishronot hadera": "哈德拉马卡比",
  "negeri sembilan": "森美兰",
  "negeri sembilan ii": "森美兰II队",
  "the elite ladies": "精英",
  "elite ladies": "精英",
  "the elite ladies fc": "精英",
  "elite ladies fc": "精英",
  "ud san pedro": "圣佩德罗",
  "isi dangkor senchey": "ISI森策",
  "dangkor senchey": "ISI森策",
  "sektzia nes tziona": "内斯锡奥纳",
  "nes tziona": "内斯锡奥纳",
  kozaf: "科扎夫",
  "maccabi kiryat ata bialik": "撒冷马比卡",
  "maccabi ironi kiryat ata bialik": "撒冷马比卡",
  "maccabi k ata bialik": "撒冷马比卡",
  "maccabi kiryat ata": "撒冷马比卡",
  "usm khenchela": "汉舍莱",
  khenchela: "汉舍莱",
  "hapoel hod hasharon": "霍德沙龙夏普尔",
  "hapoel hod ha sharon": "霍德沙龙夏普尔",
  "hod hasharon": "霍德沙龙夏普尔",
  "homs al fidaa": "霍姆斯艾菲达",
  "homs fidaa": "霍姆斯艾菲达",
  "al taliya": "塔利亚",
  taliya: "塔利亚",
  "nawair": "纽维尔",
  "al nawair": "纽维尔",
  "weg taif": "塔伊夫维吉",
  "wej taif": "塔伊夫维吉",
  "wej sc": "塔伊夫维吉",
  "weg sc": "塔伊夫维吉",
  doqarah: "多卡拉",
  "ramtha sc": "连姆沙",
  "al mesaimeer": "米萨梅尔",
  mesaimeer: "米萨梅尔",
  "dubai united ii": "迪拜联II队",
  "qatar sc": "卡塔尔体育",
  "qatar sc reserves": "卡塔尔体育后备队",
  "qatar sc reserve": "卡塔尔体育后备队",
  "as pompier": "庞皮尔",
  "as pompiers": "庞皮尔",
  pompier: "庞皮尔",
  pompiers: "庞皮尔",
  mashujaa: "马舒贾",
  "sa setif": "塞蒂夫",
  "es setif": "塞蒂夫",
  "us chaouia": "沙维雅",
  "rc kouba": "寇巴",
  "ca batna": "巴特纳",
  "manchester basketball": "曼彻斯特篮球",
  "southern indiana screaming eagles": "南印第安纳大学",
  "southern indiana": "南印第安纳大学",
  "park university buccaneers": "帕克大学",
  "park university gilbert buccaneers": "帕克大学",
  "seoul knights": "首尔SK骑士",
  "seoul sk knights": "首尔SK骑士",
};

const TEAM_ZH = new Map(Object.entries(TEAM_ZH_RAW).map(([key, value]) => [keyOf(key), value]));

const COUNTRY_TEAM_ZH: Record<string, string> = {
  japan: "日本",
  uzbekistan: "乌兹别克斯坦",
  "south korea": "韩国",
  "korea republic": "韩国",
  "republic of korea": "韩国",
  korea: "韩国",
  "korea dpr": "朝鲜",
  "north korea": "朝鲜",
  china: "中国",
  "china pr": "中国",
  "saudi arabia": "沙特",
  australia: "澳大利亚",
  thailand: "泰国",
  vietnam: "越南",
  indonesia: "印尼",
  malaysia: "马来西亚",
  india: "印度",
  iran: "伊朗",
  "ir iran": "伊朗",
  iraq: "伊拉克",
  qatar: "卡塔尔",
  "united arab emirates": "阿联酋",
  uae: "阿联酋",
  england: "英格兰",
  scotland: "苏格兰",
  wales: "威尔士",
  "northern ireland": "北爱尔兰",
  ireland: "爱尔兰",
  "republic of ireland": "爱尔兰",
  france: "法国",
  germany: "德国",
  spain: "西班牙",
  italy: "意大利",
  portugal: "葡萄牙",
  netherlands: "荷兰",
  holland: "荷兰",
  belgium: "比利时",
  brazil: "巴西",
  argentina: "阿根廷",
  mexico: "墨西哥",
  usa: "美国",
  "united states": "美国",
  "united states of america": "美国",
  canada: "加拿大",
  nigeria: "尼日利亚",
  ghana: "加纳",
  morocco: "摩洛哥",
  egypt: "埃及",
  "south africa": "南非",
  jordan: "约旦",
  lebanon: "黎巴嫩",
  turkey: "土耳其",
  turkiye: "土耳其",
  azerbaijan: "阿塞拜疆",
  greece: "希腊",
  albania: "阿尔巴尼亚",
  algeria: "阿尔及利亚",
  cameroon: "喀麦隆",
  "burkina faso": "布基纳法索",
  norway: "挪威",
  sweden: "瑞典",
  denmark: "丹麦",
  switzerland: "瑞士",
  austria: "奥地利",
  poland: "波兰",
  croatia: "克罗地亚",
  serbia: "塞尔维亚",
  ukraine: "乌克兰",
  russia: "俄罗斯",
  tunisia: "突尼斯",
  colombia: "哥伦比亚",
  chile: "智利",
  uruguay: "乌拉圭",
  peru: "秘鲁",
  ecuador: "厄瓜多尔",
  gabon: "加蓬",
  israel: "以色列",
  cyprus: "塞浦路斯",
  romania: "罗马尼亚",
  bulgaria: "保加利亚",
  hungary: "匈牙利",
  "czech republic": "捷克",
  czechia: "捷克",
  slovakia: "斯洛伐克",
  slovenia: "斯洛文尼亚",
  finland: "芬兰",
  iceland: "冰岛",
  singapore: "新加坡",
  philippines: "菲律宾",
  tanzania: "坦桑尼亚",
  bahrain: "巴林",
  jamaica: "牙买加",
  libya: "利比亚",
  kenya: "肯尼亚",
  uganda: "乌干达",
  zambia: "赞比亚",
  zimbabwe: "津巴布韦",
  senegal: "塞内加尔",
  mali: "马里",
  "ivory coast": "科特迪瓦",
  "cote d ivoire": "科特迪瓦",
  "cote divoire": "科特迪瓦",
  angola: "安哥拉",
  mozambique: "莫桑比克",
  rwanda: "卢旺达",
  ethiopia: "埃塞俄比亚",
  sudan: "苏丹",
  oman: "阿曼",
  kuwait: "科威特",
  yemen: "也门",
  syria: "叙利亚",
  palestine: "巴勒斯坦",
  bangladesh: "孟加拉",
  myanmar: "缅甸",
  cambodia: "柬埔寨",
  laos: "老挝",
  "hong kong": "中国香港",
  "chinese taipei": "中华台北",
  taiwan: "中华台北",
  "new zealand": "新西兰",
  "costa rica": "哥斯达黎加",
  honduras: "洪都拉斯",
  guatemala: "危地马拉",
  panama: "巴拿马",
  "el salvador": "萨尔瓦多",
  paraguay: "巴拉圭",
  bolivia: "玻利维亚",
  venezuela: "委内瑞拉",
  mauritania: "毛里塔尼亚",
  "trinidad and tobago": "特立尼达和多巴哥",
  gambia: "冈比亚",
  "bosnia and herzegovina": "波黑",
  bosnia: "波黑",
  "north macedonia": "北马其顿",
  macedonia: "北马其顿",
  montenegro: "黑山",
  kosovo: "科索沃",
  luxembourg: "卢森堡",
  "dr congo": "刚果民主共和国",
  congo: "刚果",
  "cape verde": "佛得角",
  "cabo verde": "佛得角",
};

function countryTeamZh(name: string): string {
  const key = keyOf(name);
  if (!key) return "";
  return COUNTRY_TEAM_ZH[key] || "";
}
const LIVE_NAME_ZH = new Map<string, string>();

function latinOnlyReserveMark(value: string): boolean {
  const latin = value.match(/[A-Za-z]+/g) || [];
  return latin.length > 0 && latin.every((token) => /^(b|ii)$/i.test(token));
}

function usableChineseName(value: string): boolean {
  if (!value || !/[\u4e00-\u9fff]/.test(value)) return false;
  if ((value.replace(/女足|女子|U-?(1[5-9]|2[0-3])|II队|B队/gi, "").match(/[\u4e00-\u9fff]/g) || []).length < 2) return false;
  if (!/[A-Za-z]/.test(value)) return true;
  if (latinOnlyReserveMark(value)) return true;
  const latin = value.match(/[A-Za-z]+/g) || [];
  return latin.length > 0 && latin.every((token) => token.length <= 3);
}

function aliasKeys(name: string): string[] {
  const raw = keyOf(name);
  if (!raw) return [];
  const keys = new Set<string>([raw]);
  const expanded = raw.replace(/\butd\b/g, "united").replace(/\bw\b/g, " ").replace(/\s+/g, " ").trim();
  if (expanded) keys.add(expanded);
  const stripped = expanded.replace(/\b(fc|cf|sc|afc|fk|sk|wfc)\b/g, " ").replace(/\s+/g, " ").trim();
  if (stripped.length >= 4) keys.add(stripped);
  const withoutAl = stripped.replace(/^al\s+/, "").trim();
  if (withoutAl.length >= 4) keys.add(withoutAl);
  return [...keys];
}

function rememberedKeys(name: string): string[] {
  const raw = keyOf(name);
  if (!raw) return [];
  const keys = new Set<string>([raw]);
  const expanded = raw.replace(/\butd\b/g, "united").replace(/\s+/g, " ").trim();
  if (expanded) keys.add(expanded);
  return [...keys];
}

function clubContextBlob(english: string, chinese: string, context: string): string {
  return `${english} ${chinese} ${context}`.toLowerCase();
}

export function contextualClubZh(english: string, chinese = "", context = ""): string {
  const blob = clubContextBlob(english, chinese, context);
  const englishKey = keyOf(english);
  const chineseName = chinese.trim();
  const saudi = /saudi|沙特|riyadh|利雅得/.test(blob);
  const egypt = /egypt|埃及|cairo|开罗/.test(blob);
  const uae = /uae|united arab|阿联酋|dubai|迪拜|arabian gulf/.test(blob) || /迪拜胜利/.test(chineseName);
  if (/\bal\s*nassr\b/.test(englishKey) || chineseName === "利雅得胜利") return "利雅得胜利";
  if (saudi && /\bnassr\b/.test(englishKey)) return "利雅得胜利";
  const nasrClub = /\bal\s*nasr\b/.test(englishKey) || chineseName === "纳萨" || chineseName === "迪拜胜利" || /艾纳斯/.test(chineseName);
  if (!nasrClub || egypt || saudi) return "";
  if (uae || chineseName === "纳萨" || /艾纳斯/.test(chineseName)) return "迪拜胜利";
  return "";
}

export function rememberTeamNamePair(english: string, chinese: string): void {
  const zh = chinese.trim();
  if (!zh || !usableChineseName(zh) || unreliableChinese(zh, english)) return;
  const pinned = dictionaryName(english) || (squadMarks(english).base ? dictionaryName(squadMarks(english).base) : "");
  const next = pinned || zh;
  for (const key of rememberedKeys(english)) {
    const previous = LIVE_NAME_ZH.get(key) || "";
    if (previous && previous !== next && !pinned) continue;
    LIVE_NAME_ZH.set(key, next);
  }
}

export function cachedTeamNameZh(english: string): string {
  for (const key of rememberedKeys(english)) {
    const cached = LIVE_NAME_ZH.get(key) || "";
    if (cached && usableChineseName(cached)) return cached;
  }
  return "";
}

const WORD_ZH: Record<string, string> = {
  united: "联合",
  city: "城",
  town: "城",
  athletic: "竞技",
  athletico: "竞技",
  atletico: "竞技",
  sporting: "竞技",
  wanderers: "流浪者",
  mumbai: "孟买",
  rovers: "流浪",
  rangers: "流浪者",
  albion: "阿尔比恩",
  county: "郡",
  real: "皇家",
  dynamo: "迪纳摩",
  dinamo: "迪纳摩",
  lokomotiv: "火车头",
  spartak: "斯巴达克",
  customs: "海关",
  police: "警察",
  army: "陆军",
  university: "大学",
  college: "学院",
  reserves: "预备队",
  reserve: "预备队",
  women: "女足",
  woman: "女足",
  ladies: "女足",
  youth: "青年",
  club: "",
  fc: "",
  sc: "",
  cf: "",
  afc: "",
  fk: "",
  sk: "",
  ac: "",
  as: "",
  the: "",
  de: "",
  al: "",
  of: "",
  phoenix: "凤凰",
  insurance: "保险",
  bank: "银行",
  sports: "体育",
  lions: "雄狮",
  stars: "星",
};

function keyOf(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim();
}

function hasLatin(value: string): boolean {
  return /[A-Za-z]/.test(value);
}

function hasHan(value: string): boolean {
  return /[\u4e00-\u9fff]/.test(value);
}

function stripClubSuffix(value: string): string {
  const next = value.replace(/足球俱乐部$/u, "").replace(/俱乐部$/u, "").trim();
  return next || value;
}

function keepRequestedClubSuffix(nameZh: string, english: string): string {
  if (/imigresen/i.test(english) && (nameZh === "移民局" || nameZh === "移民局FC")) return "移民局FC";
  return nameZh;
}

function tidyChinese(value: string): string {
  const next = stripClubSuffix(toSimplifiedZh(value))
    .replace(/(\d+)\s*岁以下/g, "U$1")
    .replace(/19岁以下/g, "U19")
    .replace(/20岁以下/g, "U20")
    .replace(/\(女\)|女子/g, "女足")
    .replace(/奧/g, "奥")
    .replace(/亞/g, "亚")
    .replace(/國/g, "国")
    .replace(/際/g, "际")
    .replace(/隊/g, "队")
    .replace(/聯/g, "联")
    .replace(/賽/g, "赛")
    .replace(/盃/g, "杯")
    .replace(/(^|[\s·・])(FC|SC|CF|AFC|FK|SK)\b/gi, "$1")
    .replace(/移民局FC/g, "移民局§FC")
    .replace(/([\u4e00-\u9fff])\s+(FC|SC|CF|AFC|FK|SK)(?=女足|U\d{2}|$)/gi, "$1$2")
    .replace(/移民局§FC/g, "移民局FC")
    .replace(/^(Al|AL)[\s-]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!/[\u4e00-\u9fff]/.test(next)) {
    return value.replace(/\s+/g, " ").trim().replace(/([A-Za-z0-9])(U\d{2})\b/gi, "$1 $2");
  }
  return next
    .replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, "$1")
    .replace(/([\u4e00-\u9fff])\s+女足/g, "$1女足")
    .replace(/([A-Za-z0-9])女足/g, "$1 女足")
    .replace(/([A-Za-z0-9])(U\d{2})\b/gi, "$1 $2")
    .replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, "$1")
    .trim();
}

const SYLLABLES: Array<[string, string]> = [
  ["sch", "施"], ["tch", "奇"], ["igh", "艾"],
  ["dia", "迪亚"], ["tia", "蒂亚"], ["sia", "西亚"],
  ["ang", "昂"], ["eng", "恩"], ["ing", "英"], ["ong", "翁"], ["ung", "翁"],
  ["lan", "兰"], ["ran", "兰"], ["man", "曼"], ["tan", "坦"], ["san", "桑"], ["ban", "班"], ["dan", "丹"], ["kan", "坎"],
  ["an", "安"], ["en", "恩"], ["in", "因"], ["on", "翁"], ["un", "温"],
  ["ia", "亚"], ["io", "约"], ["ou", "乌"], ["ee", "伊"], ["oo", "乌"],
  ["sha", "沙"], ["she", "谢"], ["shi", "希"], ["sho", "肖"], ["shu", "舒"],
  ["cha", "查"], ["che", "切"], ["chi", "奇"], ["cho", "乔"], ["chu", "楚"],
  ["tha", "萨"], ["the", "塞"], ["thi", "西"], ["tho", "索"], ["thu", "苏"],
  ["pha", "法"], ["phe", "费"], ["phi", "菲"],
  ["kha", "哈"], ["kho", "霍"],
  ["ba", "巴"], ["be", "贝"], ["bi", "比"], ["bo", "博"], ["bu", "布"],
  ["ca", "卡"], ["ce", "塞"], ["ci", "西"], ["co", "科"], ["cu", "库"],
  ["da", "达"], ["de", "德"], ["di", "迪"], ["do", "多"], ["du", "杜"],
  ["fa", "法"], ["fe", "费"], ["fi", "菲"], ["fo", "福"], ["fu", "富"],
  ["ga", "加"], ["ge", "热"], ["gi", "吉"], ["go", "戈"], ["gu", "古"],
  ["ha", "哈"], ["he", "赫"], ["hi", "希"], ["ho", "霍"], ["hu", "胡"],
  ["ja", "贾"], ["je", "杰"], ["ji", "吉"], ["jo", "乔"], ["ju", "朱"],
  ["ka", "卡"], ["ke", "凯"], ["ki", "基"], ["ko", "科"], ["ku", "库"],
  ["la", "拉"], ["le", "莱"], ["li", "利"], ["lo", "洛"], ["lu", "卢"],
  ["ma", "马"], ["me", "梅"], ["mi", "米"], ["mo", "莫"], ["mu", "穆"],
  ["na", "纳"], ["ne", "内"], ["ni", "尼"], ["no", "诺"], ["nu", "努"],
  ["pa", "帕"], ["pe", "佩"], ["pi", "皮"], ["po", "波"], ["pu", "普"],
  ["ra", "拉"], ["re", "雷"], ["ri", "里"], ["ro", "罗"], ["ru", "鲁"],
  ["sa", "萨"], ["se", "塞"], ["si", "西"], ["so", "索"], ["su", "苏"],
  ["ta", "塔"], ["te", "特"], ["ti", "蒂"], ["to", "托"], ["tu", "图"],
  ["va", "瓦"], ["ve", "韦"], ["vi", "维"], ["vo", "沃"], ["vu", "武"],
  ["wa", "瓦"], ["we", "韦"], ["wi", "维"], ["wo", "沃"],
  ["ya", "亚"], ["ye", "耶"], ["yi", "伊"], ["yo", "约"], ["yu", "尤"],
  ["za", "扎"], ["ze", "泽"], ["zi", "齐"], ["zo", "佐"], ["zu", "祖"],
  ["a", "阿"], ["e", "埃"], ["i", "伊"], ["o", "奥"], ["u", "乌"],
  ["b", "布"], ["c", "克"], ["d", "德"], ["f", "夫"], ["g", "格"], ["h", "赫"],
  ["j", "杰"], ["k", "克"], ["l", "尔"], ["m", "姆"], ["n", "恩"], ["p", "普"],
  ["r", "尔"], ["s", "斯"], ["t", "特"], ["v", "夫"], ["w", "夫"], ["z", "兹"],
];

function reserveMarkLabel(word: string): string {
  if (/^b$/i.test(word)) return "B队";
  if (/^ii$/i.test(word)) return "II队";
  return "";
}

function clubAcronym(word: string): boolean {
  if (/^(b|ii|fc|sc|cf|ac|u\d{2})$/i.test(word)) return false;
  if (/^[A-Z0-9]{2,5}$/.test(word)) return true;
  return /^[bcdfghjklmnpqrstvwxz]{2,4}$/i.test(word);
}

function transliterateWord(word: string): string {
  const lower = word.toLowerCase();
  if (WORD_ZH[lower] != null) return WORD_ZH[lower];
  const reserve = reserveMarkLabel(word);
  if (reserve) return reserve;
  if (/^u\d{2}$/i.test(word)) return word.toUpperCase();
  if (/^\d+$/.test(word)) return word;
  if (clubAcronym(word)) return word.toUpperCase();
  if (lower === "united") return "联合";
  let rest = lower.replace(/[^a-z]/g, "");
  let out = "";
  while (rest) {
    const hit = SYLLABLES.find(([latin]) => rest.startsWith(latin));
    if (!hit) {
      rest = rest.slice(1);
      continue;
    }
    out += hit[1];
    rest = rest.slice(hit[0].length);
  }
  return out;
}

function clubNameEndsWithAndW(name: string): boolean {
  return /\band\s+w$/i.test(name.trim());
}

function womenNameMark(name: string): boolean {
  if (!name || clubNameEndsWithAndW(name)) return false;
  return /women|woman|ladies|\bwfc\b|[（(]\s*w\s*[）)]|\sW$|女足|女子/i.test(name);
}

export function transliterateName(name: string): string {
  const youth = name.match(/\bU-?(1[5-9]|2[0-3])\b/i);
  const women = womenNameMark(name);
  const cleaned = name
    .replace(/\bU-?(1[5-9]|2[0-3])\b/gi, " ")
    .replace(/women|woman|ladies|\bwfc\b/gi, " ")
    .replace(/[（(]\s*w\s*[）)]/gi, " ")
    .replace(women ? /\sW$/ : /$^/, " ")
    .replace(/[()（）]/g, " ");
  const parts = cleaned.split(/[\s/_.&-]+/).map(transliterateWord).filter(Boolean);
  if (parts.length > 1 && parts[parts.length - 1] === "联合") parts[parts.length - 1] = "联";
  const base = parts.join("") || name.replace(/[A-Za-z]/g, "").trim() || "球队";
  const sounded = `${base}${women && !base.includes("女") ? "女足" : ""}${youth ? `U${youth[1]}` : ""}`;
  if (garbledTeamSound(name, sounded)) return englishTeamFallback(name);
  return sounded;
}

function englishTeamFallback(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

function garbledTeamSound(english: string, sounded: string): boolean {
  const bare = sounded.replace(/女足|U\d{2}/g, "");
  if (!bare) return true;
  if ((bare.match(/[\u4e00-\u9fff]/g) || []).length === 1) return true;
  if (/^尔/.test(bare)) return true;
  if (/克尔|夫布|尔克|姆克布|斯卡夫克|苏恩德尔/.test(bare)) return true;
  if (/塞克特齐阿内斯特齐翁阿|安卡拉凯西奥雷恩古库|布尤克塞克梅塞古库|埃塞恩莱尔埃罗克斯波尔|卡尔塔尔布尔瓦尔斯波尔|阿曼阿特巴格赫达德|马里耶特|卡弗尔阿尔萨伊阿特|扎夫拉阿|亚吉拉安曼|贾泽埃拉|埃尔奥伯|埃尔奥博乌尔|萨埃尔|安阿特尔|巴阿阿|沙巴布奥尔多恩|杜巴伊联|马卡比基斯赫罗诺特哈德洛|纳格瑞森美兰|内热里塞姆比兰|精英女足FC/.test(bare)) return true;
  const acronym = (english.match(/\b[A-Za-z]{2,5}\b/g) || []).some((token) => clubAcronym(token));
  const han = (bare.match(/[\u4e00-\u9fff]/g) || []).length;
  if (acronym && han >= 4) return true;
  if (han >= 12) return true;
  const leftover = bare.match(/[A-Za-z]{3,}/g) || [];
  if (han > 0 && leftover.some((token) => !clubAcronym(token))) return true;
  return false;
}

function keepReserveMarks(value: string): string {
  return value
    .replace(/布队/g, "B队")
    .replace(/([\u4e00-\u9fff])\s*B(?!队)/gi, "$1B队")
    .replace(/([\u4e00-\u9fff])\s*II(?!队)/gi, "$1II队")
    .replace(/B队队/g, "B队")
    .replace(/II队队/g, "II队");
}

function translateLatinRuns(value: string): string {
  return keepReserveMarks(value.replace(/[A-Za-z][A-Za-z0-9.'-]*/g, (run) => reserveMarkLabel(run) || transliterateWord(run) || ""));
}

function squadMarks(name: string): { base: string; women: boolean; youth: string } {
  const youth = name.match(/U-?(1[5-9]|2[0-3])\b/i);
  const women = womenNameMark(name) || /\b(fem|feminino|femenino)\b/i.test(name);
  const trailingWomen = women && !clubNameEndsWithAndW(name) ? /\sW$/ : /$^/;
  const base = name
    .replace(/U-?(1[5-9]|2[0-3])\b/gi, " ")
    .replace(/\b(women|ladies|wfc|fem|feminino|femenino)\b|[（(]\s*w\s*[）)]|女足|女子/gi, " ")
    .replace(trailingWomen, " ")
    .replace(/\(\s*vi\s*\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { base, women, youth: youth ? `U${youth[1]}` : "" };
}

function latinDisplayName(name: string): boolean {
  return /[A-Za-z]/.test(name) && !/[\u4e00-\u9fff]/.test(name);
}

function dedupeSquadSuffixes(name: string): string {
  return name
    .replace(/女足(?:\s*FC)?\s*女足/gi, "女足")
    .replace(/女足FC$/i, "女足")
    .replace(/(U\d{2})(?:\s*\1)+/gi, "$1")
    .replace(/二队(?:\s*(?:II队|二队))+/g, "二队")
    .replace(/II队(?:\s*二队)+/g, "二队")
    .replace(/II队(?:\s*II队)+/g, "II队")
    .replace(/II队队/g, "II队")
    .replace(/B队(?:\s*B队)+/g, "B队")
    .replace(/\s+/g, " ")
    .trim();
}

function withSquadMarks(name: string, marks: { women: boolean; youth: string }): string {
  let next = dedupeSquadSuffixes(name.trim());
  if (!next) return "";
  const spaced = latinDisplayName(next);
  if (marks.women && !next.includes("女")) next = spaced ? `${next} 女足` : `${next}女足`;
  if (marks.youth && !new RegExp(`${marks.youth}\\b`, "i").test(next)) next = `${next} ${marks.youth}`;
  return dedupeSquadSuffixes(next.replace(/([A-Za-z0-9\u4e00-\u9fff])(U\d{2})\b/gi, "$1 $2"));
}

function bareChinese(value: string): string {
  return value.replace(/女足|女子|U-?(1[5-9]|2[0-3])/gi, "").trim();
}

function unreliableChinese(source: string, english: string): boolean {
  if (!source) return false;
  if ((source.replace(/女足|U\d{2}|II队|B队/g, "").match(/[\u4e00-\u9fff]/g) || []).length === 1) return true;
  const sourceDigits = source.replace(/U-?(1[5-9]|2[0-3])/gi, "").replace(/\b(?:19|20)\d{2}\b/g, "");
  const englishDigits = english.replace(/U-?(1[5-9]|2[0-3])/gi, "").replace(/\b(?:19|20)\d{2}\b/g, "");
  const leadingClubNumber = /^\d+[\u4e00-\u9fff]/.test(source) && !/[A-Za-z]/.test(source);
  if (!leadingClubNumber && /\d/.test(sourceDigits) && /\d/.test(englishDigits) && /[\u4e00-\u9fff]/.test(source)) return true;
  if (/homosha\s*shen[gk]a/i.test(english) || source.replace(/\s/g, "") === "霍莫沙申加") return true;
  if (/布队/.test(source) && /\bB\b/i.test(english)) return true;
  if (/^尔/.test(source.replace(/女足|U\d{2}/g, ""))) return true;
  if (/克尔|夫布|尔克|姆克布|斯卡夫克|苏恩德尔|波尔特特鲁斯/.test(source)) return true;
  if (/塞克特齐阿内斯特齐翁阿|安卡拉凯西奥雷恩古库|布尤克塞克梅塞古库|埃塞恩莱尔埃罗克斯波尔|卡尔塔尔布尔瓦尔斯波尔|阿曼阿特巴格赫达德|马里耶特|卡弗尔阿尔萨伊阿特|扎夫拉阿|亚吉拉安曼|贾泽埃拉|埃尔奥伯|埃尔奥博乌尔|萨埃尔|安阿特尔|巴阿阿|沙巴布奥尔多恩|杜巴伊联|马卡比基斯赫罗诺特哈德洛|纳格瑞森美兰|内热里塞姆比兰|精英女足FC/.test(source)) return true;
  if (source.replace(/\s/g, "") === "槟城尤" && /pinang|penang/i.test(english)) return true;
  if (/夫女足$/.test(source.replace(/\s/g, "")) && womenNameMark(english)) return true;
  return false;
}

export function localizeTeamName(english: string, chinese = "", context = ""): string {
  const source = (english || chinese).trim();
  if (!source) return "";
  const marksEn = squadMarks(english || source);
  const marksZh = chinese ? squadMarks(chinese) : { base: "", women: false, youth: "" };
  const marks = {
    base: marksEn.base,
    women: marksEn.women || marksZh.women || /女足|女子/.test(chinese),
    youth: marksEn.youth || marksZh.youth,
  };
  const contextual = contextualClubZh(english || source, chinese, context) || (marks.base ? contextualClubZh(marks.base, chinese, context) : "");
  if (contextual) return withSquadMarks(contextual, marks);
  const mappedEarly = dictionaryName(english)
    || dictionaryName(source)
    || (marks.base ? dictionaryName(marks.base) : "");
  if (mappedEarly) return withSquadMarks(withReserveMark(mappedEarly, english || source), marks);
  const mapped = dictionaryName(english)
    || dictionaryName(source)
    || (marks.base ? dictionaryName(marks.base) : "")
    || (marks.base ? countryTeamZh(marks.base) : "");
  if (mapped) return withSquadMarks(withReserveMark(mapped, english || source), marks);
  const cached = cachedTeamNameZh(english) || cachedTeamNameZh(source) || (marks.base ? cachedTeamNameZh(marks.base) : "");
  if (cached && (usableChineseName(cached) || cached === "CFCI") && bareChinese(cached) && !unreliableChinese(cached, english || source)) {
    return withSquadMarks(keepReserveMarks(cached), marks);
  }
  const dictionarySource = marks.base || english || source;
  const dictionary = [marks.base ? teamNameZh(marks.base) : "", teamNameZh(dictionarySource)]
    .find((name) => name && name !== dictionarySource && name !== marks.base && /[\u4e00-\u9fff]/.test(name) && !/[A-Za-z]{3,}/.test(name))
    || "";
  if (dictionary) {
    return withSquadMarks(dictionary, marks);
  }
  const preferredRaw = chinese.trim() || (hasHan(english) ? english : "");
  const preferred = preferredRaw && unreliableChinese(preferredRaw, english || source) ? "" : preferredRaw;
  if (preferred && bareChinese(preferred)) {
    const tidy = keepReserveMarks(tidyChinese(preferred));
    if (tidy && usableChineseName(tidy) && bareChinese(tidy)) return withSquadMarks(tidy, marks);
    if (tidy && hasHan(tidy)) {
      const withoutAcronym = tidy.replace(/\b(?!B\b|II\b)[A-Z]{2,4}\b/g, "");
      const mixed = keepReserveMarks(tidyChinese(translateLatinRuns(hasHan(withoutAcronym) ? withoutAcronym : tidy)));
      if (mixed && usableChineseName(mixed) && bareChinese(mixed) && !unreliableChinese(mixed, english || source)) return withSquadMarks(mixed, marks);
    }
  }
  if (hasHan(english) && usableChineseName(english) && bareChinese(english)) return withSquadMarks(keepReserveMarks(tidyChinese(english)), marks);
  const latin = (english || source).trim();
  if (/[A-Za-z]/.test(latin) && !/[\u4e00-\u9fff]/.test(latin)) {
    if (/\bacademy\b/i.test(latin)) return withSquadMarks(englishTeamFallback(marks.base || latin), marks);
    const sounded = transliterateName(latin);
    if (sounded && /[\u4e00-\u9fff]/.test(sounded) && !unreliableChinese(sounded, latin)) {
      return withSquadMarks(sounded.replace(/\s*U\d{2}\b/gi, "").replace(/女足/g, ""), marks);
    }
    if (/[A-Za-z]/.test(latin)) return withSquadMarks(englishTeamFallback(marks.base || latin), marks);
  }
  const original = (marks.base || english || source).trim();
  return withSquadMarks(original || source, marks).replace(/([A-Za-z0-9])(U\d{2})\b/gi, "$1 $2").replace(/([A-Za-z0-9])女足/g, "$1 女足");
}

function withReserveMark(name: string, english: string): string {
  if (/\bII\b/i.test(english) && !/II|二队/.test(name)) return `${name}II队`;
  if (/\bB\b/.test(english) && !/B队|二队/.test(name) && !/\bB\b/.test(name)) return `${name}B队`;
  return keepReserveMarks(name);
}

function dictionaryName(name: string): string {
  for (const key of aliasKeys(name)) {
    const hit = TEAM_ZH.get(key);
    if (hit) return hit;
  }
  return "";
}

const CC_ZH: Record<string, string> = {
  en: "英", gb: "英", iq: "伊拉克", in: "印度", th: "泰", gr: "希", tr: "土",
  eg: "埃及", az: "阿塞", vn: "越", jp: "日", kr: "韩", cn: "中", es: "西",
  de: "德", fr: "法", it: "意", pt: "葡", br: "巴", ar: "阿", sa: "沙特",
  ir: "伊朗", ru: "俄", ua: "乌", sco: "苏", wa: "威", nir: "北爱",
  ma: "摩洛哥", om: "阿曼", ly: "利比亚", al: "阿尔巴", tn: "突尼斯", dz: "阿尔及",
};

export function countryFromCode(cc: string): string {
  return CC_ZH[cc.trim().toLowerCase()] || "";
}

export function isEnglandPremier(blob: string): boolean {
  if (/northern premier|southern premier|地区超/i.test(blob)) return false;
  if (/伊拉克|iraq|埃及|egypt|印度|india|俄罗斯|russia|乌克兰|ukraine|苏格兰|scotland|威尔士|wales|北爱|阿塞拜疆|azerbaijan|牙买加|jamaica|利比亚|libya|布隆迪|burundi|哈萨克|kazakhstan/i.test(blob)) {
    return false;
  }
  if (/英超/.test(blob) && !/伊拉克|埃及|印度|俄罗斯|乌克兰|苏格兰|威尔士/.test(blob)) return true;
  if (!/premier league/i.test(blob)) return false;
  return /england|english|英格兰|\bcc:en\b|\bcc:gb\b/i.test(blob);
}

function keepLatinClubName(shown: string, english: string): string {
  const original = (english || "").replace(/\s+/g, " ").trim();
  if (!original || /[\u4e00-\u9fff]/.test(shown)) return shown;
  const bare = shown.replace(/\s+/g, " ").trim();
  if (!bare || bare.length <= 2 || (/\bFC\b/i.test(original) && !/\bFC\b/i.test(bare))) return original;
  return bare;
}

function compactClubMarks(name: string): string {
  return name
    .replace(/([A-Za-z0-9])\s+女足/g, "$1女足")
    .replace(/([A-Za-z0-9\u4e00-\u9fff])(U\d{2})\b/gi, "$1 $2");
}

export function localizeMatchNames<T extends { leagueName: string; leagueNameZh: string; sport?: string; home: { id?: string; name: string; nameZh: string }; away: { id?: string; name: string; nameZh: string }; analysis?: MatchAnalysis | null }>(match: T): T {
  const womenFixture = /\b(women|ladies)\b|女足|女子/i.test(`${match.leagueName} ${match.leagueNameZh}`);
  const markWomen = (name: string) => {
    const tidy = dedupeSquadSuffixes(name);
    return womenFixture && tidy && !tidy.includes("女") && /[\u4e00-\u9fff]/.test(tidy) ? `${tidy}女足` : tidy;
  };
  const nameContext = `${match.leagueName} ${match.leagueNameZh}`;
  const sideName = (english: string, chinese: string) => {
    if (match.sport === "tennis") {
      const player = playerNameZh(english || chinese);
      if (player && /[\u4e00-\u9fff]/.test(player)) return player;
    }
    return localizeTeamName(english, chinese, nameContext);
  };
  const homeZh = markWomen(sideName(match.home.name, match.home.nameZh));
  const awayZh = markWomen(sideName(match.away.name, match.away.nameZh));
  const rawLeague = match.leagueNameZh === "阿曼1" || /oman 1st division/i.test(match.leagueName) ? "阿曼甲" : match.leagueNameZh;
  const teamBlob = `${match.home.name} ${match.home.nameZh} ${match.away.name} ${match.away.nameZh}`;
  const ballerLeague = ballerLeagueLabel(`${match.leagueName} ${rawLeague} ${match.leagueNameZh}`, teamBlob);
  const labeledLeague = ballerLeague || canonicalLeagueLabel(match.leagueName) || canonicalLeagueLabel(rawLeague) || canonicalLeagueLabel(`${match.leagueName} ${rawLeague}`);
  const leagueZh = labeledLeague
    || (/[\u4e00-\u9fff]/.test(rawLeague) && !/[A-Za-z]{3,}/.test(rawLeague)
      ? rawLeague
      : shortenLeagueZh(rawLeague) || rawLeague);
  const polished = labeledLeague || polishLeagueName(/[\u4e00-\u9fff]/.test(leagueZh) ? leagueZh : match.leagueNameZh, `${match.leagueName} ${match.leagueNameZh}`, match.sport || "");
  const leagueLabel = tidyChinese((ballerLeague || polished).replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, "$1"));
  const womenLeague = womenFixture && leagueLabel && !/女/.test(leagueLabel) ? `${leagueLabel}女足` : leagueLabel;
  const named = {
    ...match,
    leagueNameZh: womenLeague,
    home: { ...match.home, nameZh: keepLatinClubName(dedupeSquadSuffixes(compactClubMarks(keepRequestedClubSuffix(stripClubSuffix(toSimplifiedZh(teamNameZh(tidyChinese((homeZh || match.home.nameZh).replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, "$1"))) || tidyChinese(homeZh || match.home.nameZh))), match.home.name))), match.home.name) },
    away: { ...match.away, nameZh: keepLatinClubName(dedupeSquadSuffixes(compactClubMarks(keepRequestedClubSuffix(stripClubSuffix(toSimplifiedZh(teamNameZh(tidyChinese((awayZh || match.away.nameZh).replace(/([\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, "$1"))) || tidyChinese(awayZh || match.away.nameZh))), match.away.name))), match.away.name) },
  };
  if (!named.analysis) return named;
  return { ...named, analysis: alignAnalysisNames(named) };
}

export function shortenLeagueZh(name: string): string {
  const tidy = name
    .replace(/(\d+)\s*岁以下/g, "U$1")
    .replace(/19岁以下/g, "U19")
    .replace(/20岁以下/g, "U20")
    .replace(/超级杯|超級盃/g, "超级杯")
    .replace(/超级联赛/g, "超")
    .replace(/超级(?!杯)/g, "超")
    .replace(/甲级联赛/g, "甲")
    .replace(/乙级联赛/g, "乙")
    .replace(/锦标赛/g, "冠")
    .replace(/联赛/g, "联")
    .replace(/academy|青训队?/gi, "青训")
    .replace(/women|woman|ladies|女子/gi, "女足")
    .replace(/\s+/g, /[\u4e00-\u9fff]/.test(name) ? "" : " ")
    .trim();
  if (!/[\u4e00-\u9fff]/.test(tidy)) return tidy;
  if (tidy.includes("超级杯")) return tidy.length <= 10 ? tidy : tidy.slice(0, 10);
  const youth = tidy.match(/U\d{2}/);
  if (/[A-Za-z]{3,}/.test(tidy)) return tidy;
  if (!youth) return tidy.length <= 8 ? tidy : tidy.slice(0, 8);
  if (tidy.length <= 8 && tidy.includes(youth[0])) {
    if (tidy.includes("杯") && !tidy.endsWith("杯")) {
      const head = tidy.replace(/U\d{2}/g, "").replace(/杯/g, "");
      return `${head}${youth[0]}杯`;
    }
    return tidy;
  }
  const cup = tidy.includes("杯") ? "杯" : "";
  const head = tidy.replace(/U\d{2}/g, "").replace(/杯/g, "").replace(/联赛|联/g, "");
  return `${head.slice(0, Math.max(2, 8 - youth[0].length - cup.length))}${youth[0]}${cup}`;
}
