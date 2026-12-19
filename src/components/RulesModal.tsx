import { X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export function RulesModal({ open, onClose }: RulesModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Peraturan Permainan Kabin"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[86dvh] rounded-t-3xl sm:rounded-3xl bg-emerald-950 border border-emerald-400/25 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-emerald-400/15">
              <div>
                <h2 className="text-lg font-black text-white">Peraturan Kabin</h2>
                <p className="text-xs text-emerald-200/75">Ringkasan pusingan &amp; cara bermain</p>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-emerald-900/70 hover:bg-emerald-800 text-emerald-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-sm text-emerald-100/90 leading-relaxed">
              <div>
                <h3 className="font-extrabold text-amber-300 text-xs uppercase tracking-wider mb-1">
                  1. Dek &amp; Susunan Nilai Kad
                </h3>
                <p>
                  Menggunakan 52 kad standard (tanpa Joker) yang diagihkan habis kepada 3–8 pemain. Empat jenis bunga: <span className="font-bold text-white">Spade (♠)</span>, <span className="font-bold text-white">Lekok (♥)</span>, <span className="font-bold text-white">Kete (♣)</span>, dan <span className="font-bold text-white">Diamond (♦)</span>. Kad <span className="font-bold text-amber-300">Ace (A)</span> dipanggil <span className="font-bold text-white">Sakk</span> (contoh: Sakk Lekok, Sakk Spade, Sakk Kete, Sakk Diamond). Nilai kad dari tertinggi ke terendah:
                </p>
                <p className="mt-1 font-bold text-white text-xs bg-emerald-900/60 px-3 py-1.5 rounded-lg border border-emerald-400/15">
                  Sakk (A) &gt; K &gt; Q &gt; J &gt; 10 &gt; 9 &gt; 8 &gt; 7 &gt; 6 &gt; 5 &gt; 4 &gt; 3 &gt; 2
                </p>
              </div>

              <div>
                <h3 className="font-extrabold text-amber-300 text-xs uppercase tracking-wider mb-1">
                  2. Pusingan 1 (Mula Sakk Spade)
                </h3>
                <p>
                  Pemegang <span className="font-bold text-white">Sakk Spade (A♠)</span> WAJIB memulakan Pusingan 1 dengan meletakkan A♠. Pemain lain mengikut arah yang dipilih (<span className="font-bold text-white">Mula Kanan ↺</span> atau <span className="font-bold text-white">Mula Kiri ↻</span>) dengan kad Spade jika ada. Jika tiada Spade, pemain boleh terus membuat <span className="font-bold text-rose-300">KABIN!!</span> (pemegang A♠ wajib mengutip semua kad di meja). Jika semua mengikut Spade, kad dibuang dan pemegang Sakk Spade mengetuai Pusingan 2.
                </p>
              </div>

              <div>
                <h3 className="font-extrabold text-amber-300 text-xs uppercase tracking-wider mb-1">
                  3. Pusingan Biasa &amp; Ikut Bunga
                </h3>
                <p>
                  Ketua pusingan memilih sebarang kad untuk menetapkan <span className="font-bold text-white">Bunga Semasa</span>. Pemain seterusnya wajib mengikut bunga tersebut jika ada. Jika semua pemain berjaya mengikut bunga, semua kad di meja dibuang (<span className="font-bold text-white">Buang Kad</span>) dan pemain dengan kad tertinggi menjadi ketua pusingan seterusnya.
                </p>
              </div>

              <div>
                <h3 className="font-extrabold text-rose-400 text-xs uppercase tracking-wider mb-1">
                  4. &ldquo;KABIN!!&rdquo; (Kutip Semua Kad)
                </h3>
                <p>
                  Dari Pusingan 1 lagi, jika seorang pemain TIADA kad bunga semasa, dia boleh meletakkan sebarang kad bunga lain untuk <span className="font-bold text-rose-300">KABIN!!</span>. Pusingan berhenti serta-merta! Pemain yang meletakkan <span className="font-bold text-white">kad bunga semasa paling tinggi</span> di atas meja wajib mengutip SEMUA kad di atas meja (termasuk kad pemotong) dan memulakan pusingan seterusnya.
                </p>
              </div>

              <div>
                <h3 className="font-extrabold text-amber-300 text-xs uppercase tracking-wider mb-1">
                  5. Minta Ambil / Offer Semua Kad
                </h3>
                <p>
                  Bila-bila masa semasa bermain, tekan nama pemain lain (atau butang <span className="font-bold text-white">Ambil/Offer</span>) untuk meminta semua kad mereka atau menawarkan semua kad anda. Jika dipersetujui, pemain yang menyerahkan semua kad terus <span className="font-bold text-emerald-300">Selamat!</span> (kecuali jika dia memegang kad tertinggi di meja pada pusingan itu — perlu tunggu pusingan selesai dahulu).
                </p>
              </div>

              <div>
                <h3 className="font-extrabold text-emerald-300 text-xs uppercase tracking-wider mb-1">
                  6. Selamat, Surrender &amp; KALAH!
                </h3>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    Pemain yang menamatkan pusingan dengan 0 kad diisytiharkan <span className="font-bold text-emerald-300">Selamat!</span> dan keluar daripada giliran.
                  </li>
                  <li>
                    <span className="font-bold text-white">Kes Khas:</span> Jika anda meletakkan kad terakhir sebagai kad tertinggi, tetapi pemain selepas anda membuat <span className="font-bold text-rose-300">Kabin!!</span> pada pusingan itu, anda belum selamat dan perlu mengutip kad di meja. Jika pusingan bersih dan pemenang terus <span className="font-bold text-emerald-300">Selamat!</span>, pemain aktif seterusnya dengan kad <span className="font-bold text-white">Bunga Semasa tertinggi di meja</span> akan memulakan pusingan baharu.
                  </li>
                  <li>
                    <span className="font-bold text-white">Surrender (Menyerah Kalah):</span> Tekan ikon bendera untuk menyerah kalah — permainan tamat serta-merta dengan anda dikira <span className="font-black text-rose-400">KALAH!</span> dan semua pemain lain dikira <span className="font-bold text-emerald-300">Selamat!</span>.
                  </li>
                  <li>
                    Pemain terakhir yang masih memegang kad diisytiharkan kalah — <span className="font-black text-rose-400">KALAH!</span>
                  </li>
                </ul>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
