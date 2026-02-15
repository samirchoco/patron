
import React, { useState, useMemo } from 'react';
import { GoogleGenAI } from '@google/genai';
import { parseDraws, getFrequencies, calculateDelays, checkPacha } from './utils/logic';
import { LOTTERY_CATEGORIES } from './utils/lotteries';
import { Draw } from './types';

export default function App() {
  const [inputText, setInputText] = useState("");
  const [selectedLottery, setSelectedLottery] = useState("");
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sources, setSources] = useState<any[]>([]);

  const fetchLotteryResults = async (lotteryName: string) => {
    setIsFetching(true);
    setError(null);
    setSelectedLottery(lotteryName);
    
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const prompt = `Proporciona los últimos 115 resultados (números de 4 cifras) del sorteo "${lotteryName}" de Colombia. Formato: Solo los números de 4 cifras separados por comas, del más reciente al más antiguo. Sin texto extra.`;
      
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
        config: { tools: [{ googleSearch: {} }] },
      });

      const text = response.text || "";
      const extracted = text.match(/\d{4}/g);
      
      if (extracted && extracted.length >= 15) {
        setInputText(extracted.join("\n"));
        if (response.candidates?.[0]?.groundingMetadata?.groundingChunks) {
          setSources(response.candidates[0].groundingMetadata.groundingChunks);
        }
      } else {
        throw new Error("No se obtuvieron suficientes resultados.");
      }
    } catch (err: any) {
      setError(err.message || "Error al conectar con la fuente.");
    } finally {
      setIsFetching(false);
    }
  };

  const allHistory = useMemo(() => parseDraws(inputText), [inputText]);
  
  const stats = useMemo(() => {
    if (allHistory.length < 15) return null;

    // 1. FRECUENCIAS SOBRE HISTORIAL RECIENTE (11 SORTEOS) - Revertido de los 100
    const currentHistory = allHistory.slice(0, 11);
    const { digitFreq } = getFrequencies(currentHistory);
    const delays = calculateDelays(currentHistory);
    const latest = allHistory[0];

    // GRUPO A: Dígitos del último sorteo
    const grupoAStats = latest.digits.map(d => ({
      digit: d,
      count: digitFreq[d] || 0
    })).sort((a, b) => b.count - a.count);

    const topDigitA = grupoAStats[0].digit;

    // Pares Recientes con Posiciones Reales (Revertido a original)
    const posPairs = [
      { pair: `${latest.digits[0]}${latest.digits[1]}`, pos: [0, 1], label: '1-2' },
      { pair: `${latest.digits[0]}${latest.digits[2]}`, pos: [0, 2], label: '1-3' },
      { pair: `${latest.digits[0]}${latest.digits[3]}`, pos: [0, 3], label: '1-4' },
      { pair: `${latest.digits[1]}${latest.digits[2]}`, pos: [1, 2], label: '2-3' },
      { pair: `${latest.digits[1]}${latest.digits[3]}`, pos: [1, 3], label: '2-4' },
      { pair: `${latest.digits[2]}${latest.digits[3]}`, pos: [2, 3], label: '3-4' },
    ].map(item => ({
      ...item,
      freq: (digitFreq[parseInt(item.pair[0])] || 0) + (digitFreq[parseInt(item.pair[1])] || 0)
    })).sort((a, b) => b.freq - a.freq);

    // GRUPO B: Dígitos ausentes recientes
    const latestSet = new Set(latest.digits);
    const uniqueB = Array.from({ length: 10 }, (_, i) => i)
      .filter(d => !latestSet.has(d))
      .map(d => ({ d, f: digitFreq[d] || 0 }))
      .sort((a, b) => b.f - a.f);
    
    const bDigits = uniqueB.slice(0, 3).map(x => x.d);

    // GRUPO C: Atrasos recientes
    const sortedDelays = [...delays].sort((a, b) => b.delay - a.delay);
    const cDigits = sortedDelays.slice(0, 3).map(x => x.digit);

    // COMPLEMENTOS BC
    const complementosBC = [
      { d1: bDigits[0] ?? 0, d2: cDigits[0] ?? 1 },
      { d1: bDigits[0] ?? 0, d2: cDigits[1] ?? 2 },
      { d1: bDigits[1] ?? 3, d2: cDigits[0] ?? 1 },
      { d1: bDigits[1] ?? 3, d2: cDigits[2] ?? 3 },
      { d1: bDigits[2] ?? 4, d2: cDigits[1] ?? 2 },
      { d1: bDigits[0] ?? 0, d2: bDigits[1] ?? 3 },
    ];

    // 6. MATRIZ DE POSICIÓN ORIGINAL: El Par A vuelve a sus posiciones reales (Revertido de 3-4 final)
    const matrix6x6 = posPairs.slice(0, 6).map(row => {
      return complementosBC.map(col => {
        const result = [null, null, null, null];
        // Colocamos el Par A en sus posiciones extraídas
        result[row.pos[0]] = row.pair[0];
        result[row.pos[1]] = row.pair[1];
        // Rellenamos el resto con BC
        const emptyIndices = [0, 1, 2, 3].filter(idx => result[idx] === null);
        result[emptyIndices[0]] = col.d1.toString();
        result[emptyIndices[1]] = col.d2.toString();
        return result.join('');
      });
    });

    // 7. AUDITORÍA DE PRECISIÓN (Mantenemos 100 ciclos para el % de acierto solicitado)
    let hits4D = 0, hits3D = 0, hits4C = 0, pachaCount = 0, rep2Count = 0;
    const auditSampleSize = Math.min(allHistory.length - 1, 100);
    const auditSample = allHistory.slice(0, auditSampleSize);

    auditSample.forEach((draw, idx) => {
      if (checkPacha(draw.digits)) pachaCount++;
      const nextIdx = idx + 1;
      if (allHistory[nextIdx]) {
        const tempPrev = [...allHistory[nextIdx].digits];
        let matches = 0;
        draw.digits.forEach(d => {
          const pIdx = tempPrev.indexOf(d);
          if (pIdx !== -1) {
            matches++;
            tempPrev.splice(pIdx, 1);
          }
        });
        if (matches >= 2) rep2Count++;
      }
      
      const flatMatrix = matrix6x6.flat();
      if (flatMatrix.includes(draw.full)) hits4D++;
      if (flatMatrix.some(m => m.slice(0, 3) === draw.full.slice(0, 3) || m.slice(1, 4) === draw.full.slice(1, 4))) hits3D++;
      const targetSorted = [...draw.full].sort().join('');
      if (flatMatrix.some(m => [...m].sort().join('') === targetSorted)) hits4C++;
    });

    return {
      posPairs, grupoAStats, grupoBStats: uniqueB.slice(0, 5), bDigits, cDigits, matrix6x6, topDigitA,
      audit: {
        d4: (hits4D / auditSampleSize) * 100,
        d3: (hits3D / auditSampleSize) * 100,
        c4: (hits4C / auditSampleSize) * 100,
        pacha: (pachaCount / auditSampleSize) * 100,
        rep2: (rep2Count / auditSampleSize) * 100,
        total: auditSampleSize
      }
    };
  }, [allHistory]);

  return (
    <div className="min-h-screen bg-[#020617] text-slate-200 p-4 md:p-10 font-['Inter'] selection:bg-indigo-500/30">
      <header className="max-w-7xl mx-auto mb-12 text-center relative">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-96 bg-indigo-500/10 blur-[150px] rounded-full -z-10"></div>
        <div className="inline-block px-4 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-[10px] font-black uppercase tracking-[0.3em] mb-6">
          Sincronizado con astroluna.co
        </div>
        <h1 className="text-5xl md:text-7xl font-black text-white tracking-tighter mb-4">
          PATRÓN INTELIGENTE <span className="text-indigo-500">PRO</span>
        </h1>
        <p className="text-slate-500 max-w-2xl mx-auto font-medium">Análisis de posiciones nativas y pares recientes con auditoría de 100 ciclos.</p>
        
        {stats && (
          <button onClick={() => { setInputText(""); setSelectedLottery(""); }} 
            className="mt-8 px-8 py-3 rounded-full bg-slate-800/50 text-slate-400 text-[10px] font-black uppercase tracking-widest hover:bg-slate-700 hover:text-white transition-all border border-slate-700 active:scale-95">
            <i className="fa-solid fa-rotate-right mr-2"></i> Nuevo Sorteo
          </button>
        )}
      </header>

      {!stats && (
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8 animate-in fade-in duration-700">
          <section className="bg-slate-900/40 p-10 rounded-[3.5rem] border border-white/5 backdrop-blur-xl shadow-2xl">
            <h2 className="text-2xl font-black mb-8 text-white flex items-center gap-4">
              <span className="w-10 h-10 rounded-2xl bg-indigo-600 flex items-center justify-center text-sm italic shadow-lg shadow-indigo-500/20">L</span> Loterías Nacionales
            </h2>
            <div className="space-y-6">
              {LOTTERY_CATEGORIES.traditional.map(cat => (
                <div key={cat.day}>
                  <p className="text-[10px] font-black text-slate-600 uppercase mb-3 tracking-widest">{cat.day}</p>
                  <div className="flex flex-wrap gap-2">
                    {cat.items.map(l => (
                      <button key={l} disabled={isFetching} onClick={() => fetchLotteryResults(l)}
                        className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-800/50 border border-slate-700 hover:border-indigo-500 hover:bg-indigo-500/10 transition-all active:scale-95">
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-slate-900/40 p-10 rounded-[3.5rem] border border-white/5 backdrop-blur-xl shadow-2xl">
            <h2 className="text-2xl font-black mb-8 text-white flex items-center gap-4">
              <span className="w-10 h-10 rounded-2xl bg-emerald-600 flex items-center justify-center text-sm italic shadow-lg shadow-emerald-500/20">S</span> Sorteos Diarios
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {LOTTERY_CATEGORIES.daily.map(l => (
                <button key={l} disabled={isFetching} onClick={() => fetchLotteryResults(l)}
                  className="p-3 text-[10px] font-black rounded-xl bg-slate-800/50 border border-slate-700 hover:border-emerald-500 hover:bg-emerald-500/10 transition-all uppercase active:scale-95">
                  {l}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {isFetching && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex flex-col items-center justify-center">
          <div className="w-20 h-20 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mb-6"></div>
          <p className="text-xl font-black text-white animate-pulse tracking-widest uppercase">Escaneando Datos...</p>
        </div>
      )}

      {stats && (
        <div className="max-w-7xl mx-auto space-y-12 pb-24 animate-in fade-in zoom-in-95 duration-1000">
          
          {/* PANEL DE AUDITORÍA */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            {[
              { label: "Muestra Audit.", val: stats.audit.total, desc: "Sorteos", color: "text-white" },
              { label: "4C Directo", val: stats.audit.d4.toFixed(1) + "%", desc: "Acierto Matriz", color: "text-rose-400" },
              { label: "Tasa Pachas", val: stats.audit.pacha.toFixed(1) + "%", desc: "Histórica", color: "text-indigo-400" },
              { label: "Repetición 2D", val: stats.audit.rep2.toFixed(1) + "%", desc: "Patrón Rep.", color: "text-emerald-400" },
              { label: "Acierto 3D", val: stats.audit.d3.toFixed(1) + "%", desc: "Pleno 3C", color: "text-orange-400" },
              { label: "Acierto 4C", val: stats.audit.c4.toFixed(1) + "%", desc: "Combinado", color: "text-indigo-500" },
            ].map((item, i) => (
              <div key={i} className="bg-slate-900/80 p-6 rounded-[2.5rem] border border-white/5 shadow-2xl relative overflow-hidden group">
                <div className={`absolute top-0 right-0 w-16 h-16 blur-2xl opacity-10 rounded-full bg-current ${item.color.replace('text-', 'bg-')}`}></div>
                <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mb-2">{item.label}</p>
                <p className={`text-3xl font-black ${item.color} mb-1 tracking-tighter`}>{item.val}</p>
                <p className="text-[9px] text-slate-600 font-bold uppercase">{item.desc}</p>
              </div>
            ))}
          </div>

          {/* MATRIZ POSICIÓN ORIGINAL */}
          <section className="bg-slate-900/50 p-8 md:p-12 rounded-[4.5rem] border border-white/5 shadow-2xl overflow-x-auto backdrop-blur-3xl relative">
            <h2 className="text-3xl font-black mb-14 text-center text-white tracking-tighter uppercase">
              Matriz de Posición <span className="text-indigo-500">A + Complemento BC</span>
            </h2>
            <div className="min-w-[1100px]">
              <table className="w-full border-separate border-spacing-4">
                <thead>
                  <tr>
                    <th className="p-4 text-[11px] font-black text-slate-500 uppercase text-left w-[200px]">Par A (Posición Nativa)</th>
                    {[1,2,3,4,5,6].map(n => (
                      <th key={n} className="p-4 bg-slate-950/60 rounded-3xl border border-white/5 text-slate-600 text-[9px] font-black uppercase tracking-tighter">Variación BC {n}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stats.matrix6x6.map((row, i) => (
                    <tr key={i}>
                      <td className="p-6 bg-slate-950 rounded-[2.5rem] border border-indigo-500/20 text-center shadow-inner">
                        <div className="text-2xl font-black text-indigo-400 tracking-tighter">{stats.posPairs[i].pair}</div>
                        <div className="text-[9px] font-black text-slate-600 uppercase mt-1 tracking-widest">Posición {stats.posPairs[i].label}</div>
                      </td>
                      {row.map((cell, j) => {
                        const isMaster = i === 0 && j === 0;
                        return (
                          <td key={j} className={`p-8 rounded-[3rem] border text-center transition-all cursor-pointer hover:scale-110 hover:z-10 relative ${isMaster ? 'bg-indigo-600/10 border-indigo-500 shadow-[0_0_50px_rgba(79,70,229,0.3)]' : 'bg-slate-950/40 border-white/5'}`}>
                            <span className={`text-4xl font-black tracking-tighter ${isMaster ? 'text-white' : 'text-slate-200'}`}>{cell}</span>
                            {isMaster && (
                              <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-1 bg-indigo-500 text-white text-[8px] font-black rounded-full uppercase tracking-[0.2em] shadow-lg shadow-indigo-500/50">
                                MASTER
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* DASHBOARD DE FRECUENCIAS */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-slate-900/40 p-10 rounded-[3.5rem] border border-white/5">
              <h3 className="text-xl font-black text-white mb-10">Frecuencia Grupo A (Recientes)</h3>
              <div className="grid grid-cols-4 gap-4">
                {stats.grupoAStats.map((item, idx) => (
                  <div key={idx} className="bg-slate-950 p-6 rounded-[2rem] border border-white/5 flex flex-col items-center group hover:border-indigo-500/50 transition-all">
                    <span className="text-4xl font-black text-white mb-2">{item.digit}</span>
                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Frec: {item.count}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-slate-900/40 p-10 rounded-[3.5rem] border border-white/5">
              <h3 className="text-xl font-black text-white mb-10">Frecuencia Grupo B (Ausentes)</h3>
              <div className="grid grid-cols-5 gap-3">
                {stats.grupoBStats.map((item, idx) => (
                  <div key={idx} className="bg-slate-950 p-5 rounded-[1.8rem] border border-white/5 flex flex-col items-center group hover:border-emerald-500/50 transition-all">
                    <span className="text-3xl font-black text-emerald-400 mb-1">{item.d}</span>
                    <span className="text-[9px] font-black text-slate-500 uppercase">Frec: {item.f}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ELECCIONES MAESTRAS */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-gradient-to-br from-indigo-900/40 to-slate-950 p-10 rounded-[4rem] border border-white/10 relative group hover:-translate-y-2 transition-all shadow-2xl">
              <p className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.3em] mb-4">Elección Master</p>
              <p className="text-7xl font-black text-white tracking-tighter mb-4">{stats.matrix6x6[0][0]}</p>
              <p className="text-[11px] text-slate-500 font-bold uppercase italic">Cruce Top 1 Frecuencias</p>
            </div>
            
            <div className="bg-gradient-to-br from-emerald-900/40 to-slate-950 p-10 rounded-[4rem] border border-white/10 relative group hover:-translate-y-2 transition-all shadow-2xl">
              <p className="text-[10px] font-black text-emerald-400 uppercase tracking-[0.3em] mb-4">Pacha Inteligente</p>
              <p className="text-7xl font-black text-white tracking-tighter mb-4">{stats.bDigits[0]}{stats.bDigits[1]}{stats.topDigitA}{stats.topDigitA}</p>
              <p className="text-[11px] text-slate-500 font-bold uppercase italic">Grupo B + Doble Top A</p>
            </div>

            <div className="bg-gradient-to-br from-rose-900/40 to-slate-950 p-10 rounded-[4rem] border border-white/10 relative group hover:-translate-y-2 transition-all shadow-2xl">
              <p className="text-[10px] font-black text-rose-400 uppercase tracking-[0.3em] mb-4">Inversión Atraso</p>
              <p className="text-7xl font-black text-white tracking-tighter mb-4">{stats.cDigits[0]}{stats.cDigits[1]}{stats.bDigits[0]}{stats.bDigits[1]}</p>
              <p className="text-[11px] text-slate-500 font-bold uppercase italic">Atraso C + Calor Grupo B</p>
            </div>
          </div>

          {sources.length > 0 && (
            <div className="flex flex-wrap justify-center gap-10 opacity-20 hover:opacity-100 transition-all duration-700 pt-10 border-t border-white/5">
              {sources.slice(0, 4).map((s, i) => (
                <a key={i} href={s.web?.uri} target="_blank" className="text-[9px] font-black text-indigo-400 underline underline-offset-4 uppercase tracking-widest">
                  Fuente: {s.web?.title?.slice(0, 30)}
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
