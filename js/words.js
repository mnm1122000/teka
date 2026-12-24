// TEKA! — word bank. Every word has a Malay and an English name; a guess in either language counts.
// Line format:  category: malay=english=other accepted spellings/…; …
const EASY = `
Animal: kucing=cat=kitten; anjing=dog=puppy; ikan=fish; burung=bird; ular=snake; gajah=elephant; arnab=rabbit=bunny; itik=duck; ayam=chicken=hen/ayam jantan; katak=frog; kura-kura=turtle=tortoise/penyu; rama-rama=butterfly=kupu-kupu; lebah=bee; labah-labah=spider; monyet=monkey=kera; lembu=cow; kuda=horse; singa=lion; siput=snail; ketam=crab
Food: epal=apple; pisang=banana; telur=egg; aiskrim=ice cream=ais krim; kek=cake=kek hari jadi/birthday cake; roti=bread; tembikai=watermelon; nanas=pineapple; cendawan=mushroom; lobak merah=carrot=lobak; durian=durian; burger=burger=hamburger; piza=pizza; gula-gula=candy=sweets/sweet; jagung=corn; anggur=grapes=grape; donat=donut=doughnut; cili=chilli=chili/lada
Thing: rumah=house=home; kereta=car; pokok=tree; bunga=flower; matahari=sun; bulan=moon; bintang=star; awan=cloud; payung=umbrella; kerusi=chair; meja=table=desk; katil=bed; pintu=door; tingkap=window; kunci=key; jam=clock=watch; buku=book; pensel=pencil; gunting=scissors; cawan=cup=mug; sudu=spoon; topi=hat=cap; kasut=shoe=shoes; cermin mata=glasses=spectacles/spek; baju=shirt=t-shirt/tshirt; bola=ball=football; belon=balloon; layang-layang=kite=wau; basikal=bicycle=bike; bas=bus; kapal terbang=aeroplane=airplane/plane; bot=boat=ship/kapal/sampan; roket=rocket; tangga=ladder=stairs; lampu=lamp=light/mentol/bulb; lilin=candle; telefon=phone=telephone/handphone; televisyen=television=tv; kamera=camera; gitar=guitar; hadiah=gift=present; bendera=flag; api=fire; hati=heart=jantung/love; mahkota=crown; pisau=knife; beg=bag=backpack/beg sekolah; penyapu=broom
Body: mata=eye=eyes; tangan=hand; telinga=ear; hidung=nose; gigi=tooth=teeth; mulut=mouth; kaki=foot=leg/feet
Place: gunung=mountain=bukit/hill; pantai=beach; pulau=island; jambatan=bridge; masjid=mosque; sekolah=school
Weather: hujan=rain; pelangi=rainbow; kilat=lightning=petir/thunder
`;
const MEDIUM = `
Animal: buaya=crocodile=alligator; penguin=penguin; zirafah=giraffe; dinosaur=dinosaur; jerung=shark=ikan yu; sotong=squid=octopus/sotong kurita; ikan paus=whale=paus; burung hantu=owl; nyamuk=mosquito; lipas=cockroach; semut=ant; kelawar=bat; unta=camel; kambing=goat; tupai=squirrel; cicak=gecko=lizard; harimau=tiger; helang=eagle; tikus=mouse=rat; udang=prawn=shrimp; obor-obor=jellyfish; badak=rhino=rhinoceros/badak sumbu; naga=dragon
Food: nasi lemak=nasi lemak; satay=satay=sate; roti canai=roti canai=roti prata; teh tarik=teh tarik=pulled tea; ketupat=ketupat; cendol=cendol; mi goreng=fried noodles=mee goreng/maggi goreng/noodles/mi/mee; sup=soup; kopi=coffee; kelapa=coconut; rambutan=rambutan; popcorn=popcorn=bertih jagung; kentang goreng=french fries=fries; coklat=chocolate; tebu=sugar cane=sugarcane; bawang=onion; manggis=mangosteen; lemang=lemang
Thing: seterika=iron=sterika; peti sejuk=fridge=refrigerator/peti ais; mesin basuh=washing machine; kipas=fan=kipas siling; lampu isyarat=traffic light=traffic lights/lampu trafik; helikopter=helicopter; motosikal=motorcycle=motorbike/motor/motosikal; kereta api=train=keretapi; kapal selam=submarine; teropong=binoculars=telescope/teleskop; kompas=compass; sauh=anchor; piano=piano; dram=drum=drums/gendang; mikrofon=microphone=mic; robot=robot; komputer=computer=laptop/komputer riba; berus gigi=toothbrush; sabun=soap; sikat=comb; cermin=mirror; cincin=ring; songkok=songkok; tali leher=necktie=tie; stokin=socks=sock/sarung kaki; sarung tangan=gloves=glove; ubat=medicine=pill/pills; jarum=needle=syringe/suntikan; tukul=hammer; gergaji=saw; paku=nail; baldi=bucket=pail; paip=tap=faucet/pipe; tilam=mattress; bantal=pillow; selimut=blanket; khemah=tent; pedang=sword; topeng=mask; dadu=dice=die; piala=trophy=cup; duit=money=wang/cash; dompet=wallet=purse; kuali=wok=frying pan/pan; cerek=kettle; pasu=vase=flower pot; sangkar=cage; perangkap tikus=mousetrap=mouse trap; gasing=spinning top=top; keris=keris=kris; becak=trishaw=beca; skuter=scooter; tayar=tyre=tire/wheel/roda
Place: hospital=hospital=klinik/clinic; tandas=toilet=bathroom/bilik air; istana=castle=palace; menara=tower; penjara=prison=jail; zoo=zoo; hutan=forest=jungle; air terjun=waterfall; sungai=river; gua=cave; sawah=paddy field=paddy/sawah padi/rice field; gunung berapi=volcano; kolam renang=swimming pool=pool; rumah api=lighthouse; taman permainan=playground; tanah perkuburan=graveyard=cemetery/kubur; stesen minyak=petrol station=gas station/petrol pump
Person: doktor=doctor; polis=police=policeman/police officer; bomba=firefighter=fireman/ahli bomba; cikgu=teacher=guru; angkasawan=astronaut; badut=clown; raja=king; permaisuri=queen=ratu; hantu=ghost; pontianak=pontianak=vampire; bayi=baby; lanun=pirate; nelayan=fisherman; ninja=ninja; tukang masak=chef=cook; ahli silap mata=magician; pengantin=bride=groom/pengantin baru; duyung=mermaid=ikan duyung; makcik kantin=canteen lady
Action: tidur=sleep=sleeping; berenang=swimming=swim; memancing=fishing=pancing; mandi=shower=bathing/bath; menangis=crying=cry/nangis; ketawa=laughing=laugh/gelak; berlari=running=run/lari; memasak=cooking=cook/masak; menari=dancing=dance/tari; berdoa=praying=pray/doa; menyapu=sweeping=sweep; menjerit=screaming=scream/shouting/jerit; membaca=reading=read/baca
`;
const HARD = `
Malaysia: gotong-royong=gotong royong; balik kampung=balik kampung=going home; pasar malam=night market; menara berkembar=twin towers=klcc/petronas twin towers; tarian singa=lion dance; durian runtuh=windfall=durian runtuh; mamak=mamak=kedai mamak; duit raya=duit raya=raya money/sampul raya; sepak takraw=sepak takraw=takraw; congkak=congkak; wayang kulit=shadow puppet=shadow puppets; rumah panjang=longhouse=long house; tapau=takeaway=take away/bungkus; jalan sesak=traffic jam=jem/jammed; banjir=flood; buka puasa=breaking fast=iftar/berbuka; rukun tetangga=neighbourhood watch; tol=toll=plaza tol/toll gate; pelamin=wedding dais=pelamin
Saying: kaki ayam=barefoot; buah hati=sweetheart; lipas kudung=very busy person; ada udang di sebalik batu=hidden motive=udang di sebalik batu; seperti kucing dengan anjing=like cat and dog=macam kucing dengan anjing; besar kepala=big headed=stubborn; mata duitan=money minded=money face; tangan panjang=light fingered=thief/pencuri; panas baran=hot tempered=hot temper; muka tembok=thick skinned=shameless
Idea: mimpi=dream=mimpi ngeri; cinta=love; masa=time; graviti=gravity; rahsia=secret; cemburu=jealous=jealousy; malu=shy=embarrassed; takut=scared=fear/afraid; lapar=hungry=hunger; bosan=bored=boring; kaya=rich; perang=war; muzik=music; sejuk=cold; penat=tired; gema=echo; bayang-bayang=shadow; wifi=wifi=wi-fi/internet; kata laluan=password; bateri habis=low battery=flat battery/bateri lemah; hari jadi=birthday; undang-undang=law; ekonomi=economy; kebakaran=fire outbreak=house on fire/fire; gempa bumi=earthquake; bercuti=holiday=vacation/cuti
Action: bersin=sneezing=sneeze; berdengkur=snoring=snore; berswafoto=taking a selfie=selfie; bersembunyi=hiding=hide and seek/sorok-sorok/sembunyi; tersedak=choking=choke; tergelincir=slipping=slip/slipped/jatuh; berbisik=whispering=whisper; ponteng sekolah=skipping school=playing truant/ponteng; lambat bangun=waking up late=oversleep/bangun lambat; beratur=queueing=queue/queuing; tarik tali=tug of war; lompat tali=skipping rope=jump rope; pecah rumah=burglary=robbery/rompakan; curi tulang=slacking off=lazy/malas; mabuk laut=seasick=mabuk; sakit gigi=toothache; sakit perut=stomach ache=stomachache; patah hati=broken heart=heartbroken/putus cinta; main mata=flirting=wink/winking; kena saman=getting a fine=saman/fined
Thing: papan catur=chessboard=chess/catur; enjin=engine; satelit=satellite; magnet=magnet; labirin=maze; orang-orang=scarecrow; mesin masa=time machine; kotak hitam=black box; peta harta karun=treasure map=peta; tali pinggang keledar=seat belt=seatbelt; lif=lift=elevator; eskalator=escalator; pemadam api=fire extinguisher; kad pengenalan=identity card=ic/mykad; mesin atm=atm machine=atm; bom=bomb; piring terbang=ufo=flying saucer; tulang=bone; tengkorak=skull; kuman=germ=bacteria/virus/bakteria
`;
const PROMPTS = `
Sarapan paling sedap=The best breakfast
Benda pertama yang kau selamatkan kalau rumah terbakar=The first thing you'd save from a fire
Haiwan yang paling macam aku=The animal that is most like me
Haiwan yang paling macam kau=The animal that is most like you
Tempat percutian impian kita=Our dream holiday
Benda paling menakutkan=The scariest thing
Benda yang aku selalu hilangkan=The thing I always lose
Minuman wajib di kedai mamak=The drink you always order at the mamak
Apa yang kita buat bila bosan=What we do when we're bored
Buah paling sedap=The best fruit
Kerja impian aku=My dream job
Kerja impian kau=Your dream job
Benda yang patut ada dalam beg=Something that should be in every bag
Benda paling mahal dalam rumah=The most expensive thing at home
Hadiah hari jadi paling teruk=The worst birthday present
Kenderaan paling best=The best way to travel
Benda yang buat aku menangis=Something that makes me cry
Benda yang buat kau marah=Something that makes you angry
Makanan yang aku tak akan makan=Food I will never eat
Superpower pilihan aku=The superpower I'd pick
Benda untuk dibawa ke pulau terpencil=What to bring to a desert island
Sukan yang kita patut cuba=A sport we should try
Benda pertama aku pegang waktu pagi=The first thing I touch in the morning
Muka kau bila lapar=Your face when you're hungry
Muka aku bila tidur=My face when I'm asleep
Benda yang mengingatkan aku pada kau=Something that reminds me of you
Kalau kita buka kedai, kita jual…=If we opened a shop, we'd sell…
Benda dalam poket aku sekarang=What is in my pocket right now
Pengakhir hari yang sempurna=The perfect end to a day
Benda paling berguna di dapur=The most useful thing in the kitchen
Cuaca paling best=The best weather
Kuih raya paling power=The best Raya cookie or kuih
`;

const parse = (txt, d) => txt.trim().split('\n').flatMap((line) => {
  const k = line.indexOf(':');
  const cat = line.slice(0, k).trim();
  return line.slice(k + 1).split(';').map((w) => {
    const [ms, en, alt] = w.split('=').map((x) => x.trim());
    return { ms, en: en || ms, alt: alt ? alt.split('/').map((x) => x.trim()) : [], cat, d };
  });
});
export const WORDS = [...parse(EASY, 1), ...parse(MEDIUM, 2), ...parse(HARD, 3)].map((w, i) => ({ id: i, ...w }));
export const SEHATI = PROMPTS.trim().split('\n').map((l, i) => { const [ms, en] = l.split('='); return { id: i, ms, en }; });
export const CAT_MS = { Animal: 'Haiwan', Food: 'Makanan', Thing: 'Benda', Body: 'Badan', Place: 'Tempat', Weather: 'Cuaca', Person: 'Orang', Action: 'Perbuatan', Malaysia: 'Malaysia', Saying: 'Peribahasa', Idea: 'Idea', Custom: 'Kita-kita' };
