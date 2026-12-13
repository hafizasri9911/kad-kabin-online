# Panduan Deploy Kabin ke Vercel + Firebase (Mod Online & Sembang Suara)

Ikuti langkah demi langkah di bawah untuk melancarkan permainan kad **Kabin** secara online supaya kawan-kawan anda boleh bermain bersama melalui pautan Vercel.

---

## 1. Sediakan Firebase (Percuma — Pelan Spark)

1. Buka [Firebase Console](https://console.firebase.google.com/) dan klik **Create a project** (contoh nama: `kabin-online`).
2. **Aktifkan Anonymous Authentication:**
   - Pergi ke **Build > Authentication > Get started**.
   - Dalam tab **Sign-in method**, aktifkan **Anonymous** dan klik **Save**.
3. **Cipta Realtime Database:**
   - Pergi ke **Build > Realtime Database > Create Database**.
   - Pilih lokasi pelayan **`asia-southeast1` (Singapore)** supaya sambungan di Malaysia paling laju.
   - Pilih **Start in locked mode** dahulu dan klik **Enable**.
4. **Pasang Peraturan Keselamatan (`database.rules.json`):**
   - Pergi ke tab **Rules** di Realtime Database.
   - Salin semua kandungan fail [`database.rules.json`](./database.rules.json) dari projek ini dan tampal ke dalam editor Rules.
   - Klik **Publish**.
5. **Dapatkan Konfigurasi Web App:**
   - Klik ikon gear (**Project settings**) > skrol ke bahagian **Your apps** > klik ikon Web (`</>`).
   - Daftar app (contoh: `kabin-web`) dan salin nilai `apiKey`, `authDomain`, `databaseURL`, `projectId`, dan `appId`.

---

## 2. Muat Naik Kod ke GitHub

1. Cipta repositori baru di [GitHub](https://github.com/new) (contoh: `kad-kabin-online`).
2. Jalankan arahan ini di terminal folder projek:
   ```bash
   git remote add origin https://github.com/USERNAME_ANDA/kad-kabin-online.git
   git push -u origin main
   ```

---

## 3. Import & Deploy ke Vercel

1. Buka [Vercel](https://vercel.com/) > **Add New... > Project**.
2. Import repositori GitHub anda (Vercel akan mengesan **Vite** secara automatik melalui [`vercel.json`](./vercel.json)).
3. Buka bahagian **Environment Variables** dan masukkan semua pemboleh ubah dari Firebase tadi:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_DATABASE_URL`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_APP_ID`
   *(Pilihan jika perlu TURN: `VITE_TURN_URL`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL`)*
4. Klik **Deploy** dan tunggu sehingga pautan siap (contoh: `https://kabin-anda.vercel.app`).

---

## 4. Benarkan Domain Vercel di Firebase Auth

1. Kembali ke **Firebase Console > Authentication > Settings > Authorized domains**.
2. Klik **Add domain** dan masukkan domain Vercel anda (contoh: `kabin-anda.vercel.app`).
3. Simpan perubahan. (Jika langkah ini dilangkau, log masuk automatik di mod online akan disekat.)

---

## 5. Cara Bermain Dengan Kawan

1. Buka laman Vercel anda dan klik **Main Dengan Kawan (Online + Suara)**.
2. Klik **Cipta Bilik Baru**.
3. Tekan butang **WhatsApp** atau **Salin Pautan** untuk menghantar kod bilik kepada kawan-kawan.
4. Kawan hanya perlu buka pautan tersebut, masukkan nama mereka, dan tunggu hos menekan **Mula Permainan**.
5. Tekan butang **Suara** (ikon mikrofon) untuk berbual secara langsung!

---

## 6. Nota Penting, Admin Bilik & Had Teknikal

- **Akses Admin Padam Bilik:** Di halaman **Main Dengan Kawan**, tekan butang **Admin** di penjuru kanan atas untuk menetapkan **PIN Admin** peribadi anda kali pertama (4–32 aksara). Selepas ditetapkan, PIN disimpan di `adminConfig/pin` (tidak boleh dibaca oleh pemain lain melalui Firebase Rules) dan hanya anda boleh memadam mana-mana bilik aktif. Jika terlupa PIN, anda boleh lihat atau tukar nilai `adminConfig/pin` di **Firebase Console > Realtime Database > Data**.
- **Sembang suara perlukan HTTPS:** Pelayar telefon hanya membenarkan akses mikrofon pada laman HTTPS (berfungsi dengan baik di Vercel, tetapi tidak pada IP LAN `http://192.168.x.x` biasa).
- **Rangkaian mudah alih ketat (NAT/Firewall):** Sesetengah rangkaian data mudah alih menyekat sambungan terus WebRTC (P2P). Jika kawan tidak dapat dengar suara antara satu sama lain, daftar pelayan **TURN** percuma (seperti Metered Open Relay atau Cloudflare Calls TURN) dan masukkan `VITE_TURN_URL`, `VITE_TURN_USERNAME`, serta `VITE_TURN_CREDENTIAL` di Vercel.
- **Pelan Firebase Spark percuma sudah mencukupi** untuk bermain bersama rakan dan keluarga.
- **Hos mesti kekal membuka tab permainan:** Enjin permainan berjalan di pelayar hos. Jika hos menutup tab atau terputus internet, permainan akan terhenti sementara sehingga hos menyambung semula.
- **Ujian tempatan (Emulator Firebase):**
  - Terminal 1: `npm run emulators`
  - Terminal 2: `npm run dev:online`
