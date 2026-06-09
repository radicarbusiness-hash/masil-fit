'use client';
import { useState, useRef, useEffect } from 'react';

type PreviewHints = {
  widthBulge: boolean;
  instepBulge: boolean;
  heelWear: boolean;
};

type DiscomfortOption = {
  value: string;
  label: string;
  zones: string[];
};

const DISCOMFORT_OPTIONS: DiscomfortOption[] = [
  { value: 'width-tight', label: '발볼이 좁았어요', zones: ['width'] },
  { value: 'instep-tight', label: '발등이 조였어요', zones: ['instep'] },
  { value: 'toe-tight', label: '앞코가 눌렸어요', zones: ['toe'] },
  { value: 'heel-slip', label: '뒤꿈치가 벗겨졌어요', zones: ['heel'] },
  { value: 'toe-long', label: '발가락 끝이 닿았어요', zones: ['toe'] },
  { value: 'overall-loose', label: '전체적으로 헐거웠어요', zones: ['general'] },
];

function orderDiscomfortOptions(hints: PreviewHints | null) {
  if (!hints || (!hints.widthBulge && !hints.heelWear && !hints.instepBulge)) {
    return DISCOMFORT_OPTIONS;
  }

  const priority = (opt: (typeof DISCOMFORT_OPTIONS)[number]) => {
    const tiers: number[] = [];
    if (hints.widthBulge && opt.zones.includes('width')) tiers.push(0);
    if (hints.heelWear && opt.zones.includes('heel')) tiers.push(hints.widthBulge ? 1 : 0);
    if (hints.instepBulge && opt.zones.includes('instep')) {
      tiers.push(hints.widthBulge && hints.heelWear ? 2 : hints.widthBulge || hints.heelWear ? 1 : 0);
    }
    return tiers.length ? Math.min(...tiers) : 10;
  };

  return [...DISCOMFORT_OPTIONS].sort((a, b) => priority(a) - priority(b));
}

function getStep2Insight(hints: PreviewHints | null) {
  if (!hints) return null;
  const parts: string[] = [];
  if (hints.widthBulge) parts.push('발볼 팽창');
  if (hints.heelWear) parts.push('뒤꿈치 마모');
  if (hints.instepBulge) parts.push('발등 팽창');
  if (parts.length === 0) return null;
  const focus =
    hints.widthBulge && hints.heelWear
      ? '발볼·뒤꿈치 관련 질문을 먼저'
      : hints.widthBulge
        ? '발볼 관련 질문을 먼저'
        : hints.heelWear
          ? '뒤꿈치 관련 질문을 먼저'
          : '발등 관련 질문을 먼저';
  return `사진에서 ${parts.join(', ')}이 감지됐어요. ${focus} 드릴게요.`;
}

export default function Home() {
  const [step, setStep] = useState(1);
  const [selectedProduct, setSelectedProduct] = useState<string | null>(null);
  const [size, setSize] = useState(265);
  const [width, setWidth] = useState('regular');
  const [instep, setInstep] = useState('regular');
  const [discomforts, setDiscomforts] = useState<string[]>([]);
  const [images, setImages] = useState<{[key: string]: File | null}>({
    full: null, side: null, outsole: null, heel: null
  });
  const [imagePreviews, setImagePreviews] = useState<{[key: string]: string | null}>({
    full: null, side: null, outsole: null, heel: null
  });
  const [detectedShoe, setDetectedShoe] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<{role: 'user'|'ai', text: string}[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [activeImage, setActiveImage] = useState<string>('full');
  const [results, setResults] = useState<any>(null);
  const [analysisLog, setAnalysisLog] = useState<{message: string, progress: number, marker?: {zone: string, label: string, type: string} | null, marker2?: {zone: string, label: string, type: string} | null}[]>([]);
  const [currentProgress, setCurrentProgress] = useState(0);
  const [visionResult, setVisionResult] = useState<any>(null);
  const [previewHints, setPreviewHints] = useState<PreviewHints | null>(null);
  const [previewInsight, setPreviewInsight] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [scanPosition, setScanPosition] = useState(0);
  const [scanMarkers, setScanMarkers] = useState<{x: number, y: number, label: string, type: string}[]>([]);
  const imageSlots = [
    { id: 'full', label: '전체 사진', desc: '신발 전체가 보이게', icon: '👟' },
    { id: 'side', label: '옆면', desc: '측면 전체', icon: '📐' },
    { id: 'outsole', label: '밑창', desc: '뒤집어서 찍어주세요', icon: '⬇️' },
    { id: 'heel', label: '뒤꿈치', desc: '뒤에서 찍어주세요', icon: '🦶' },
  ];
  const slotRefs = {
    full: useRef<HTMLInputElement>(null),
    side: useRef<HTMLInputElement>(null),
    outsole: useRef<HTMLInputElement>(null),
    heel: useRef<HTMLInputElement>(null),
  };

  const toggleDiscomfort = (val: string) => {
    setDiscomforts(prev => prev.includes(val) ? prev.filter(d => d !== val) : [...prev, val]);
  };

  const hasAnyImage = () => Object.values(images).some(Boolean);

  const goToStep2 = async () => {
    if (!hasAnyImage()) {
      setPreviewHints(null);
      setPreviewInsight(null);
      setStep(2);
      return;
    }

    setPreviewLoading(true);
    setPreviewHints(null);
    setPreviewInsight(null);

    try {
      const formData = new FormData();
      Object.entries(images).forEach(([key, file]) => {
        if (file) formData.append(key, file);
      });
      const res = await fetch('/api/preview', { method: 'POST', body: formData });
      const data = await res.json();
      if (data.hints) setPreviewHints(data.hints);
      if (data.detectedShoe && data.detectedShoe !== 'undefined undefined') {
        setDetectedShoe(data.detectedShoe);
      }
      setPreviewInsight(data.insight || getStep2Insight(data.hints));
    } catch {
      setPreviewHints(null);
      setPreviewInsight(null);
    } finally {
      setPreviewLoading(false);
      setStep(2);
    }
  };

  const orderedDiscomfortOptions = orderDiscomfortOptions(previewHints);
  const isPriorityOption = (value: string) => {
    if (!previewHints) return false;
    if (previewHints.widthBulge && value === 'width-tight') return true;
    if (previewHints.heelWear && value === 'heel-slip') return true;
    if (previewHints.instepBulge && value === 'instep-tight') return true;
    return false;
  };

  const handleSlotImage = (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setImages(prev => ({ ...prev, [id]: file }));
      setImagePreviews(prev => ({ ...prev, [id]: URL.createObjectURL(file) }));
    }
  };

  const analyze = async () => {
    setStep(3);
    setAnalysisLog([]);
    setCurrentProgress(0);
    setScanMarkers([]);
    setScanPosition(0);
    setDetectedShoe(null);
    setActiveImage('full');

    const formData = new FormData();
    Object.entries(images).forEach(([key, file]) => {
      if (file) formData.append(key, file);
    });
    formData.append('discomforts', JSON.stringify(discomforts));
    formData.append('size', String(size));
    formData.append('width', width);
    formData.append('instep', instep);
    formData.append('selectedProduct', selectedProduct || '');

    try {
      const res = await fetch('/api/analyze', { method: 'POST', body: formData });
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value);
        const lines = text.split('\n').filter(l => l.startsWith('data: '));
        for (const line of lines) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.error) { alert(data.error); setStep(2); return; }
            if (data.message) {
              setAnalysisLog(prev => [...prev, { message: data.message, progress: data.progress, marker: data.marker, marker2: data.marker2 }]);
              setCurrentProgress(data.progress);
            }
            if (data.detectedShoe && data.detectedShoe !== 'undefined undefined') setDetectedShoe(data.detectedShoe);
            if (data.activeImage) setActiveImage(data.activeImage);
            if (data.done) {
              setResults(data.results);
              setVisionResult(data.visionResult);
              setStep(4);
            }
          } catch {}
        }
      }
    } catch {
      alert('오류 발생'); setStep(2);
    }
  };

  const sendChat = async () => {
    if (!chatInput.trim()) return;
    const userMsg = chatInput.trim();
    setChatInput('');
    const newMessages = [...chatMessages, { role: 'user' as const, text: userMsg }];
    setChatMessages(newMessages);
    setChatLoading(true);

    try {
      const formData = new FormData();
      formData.append('message', userMsg);
      formData.append('currentShoe', detectedShoe || '');
      formData.append('history', JSON.stringify(newMessages));
      
      const primaryFile = images.full || images.side || images.outsole || images.heel;
      if (primaryFile) formData.append('image', primaryFile);

      const res = await fetch('/api/chat', { method: 'POST', body: formData });
      const data = await res.json();
      setChatMessages(prev => [...prev, { role: 'ai', text: data.reply }]);
    } catch {
      setChatMessages(prev => [...prev, { role: 'ai', text: '죄송해요, 오류가 발생했어요.' }]);
    } finally {
      setChatLoading(false);
    }
  };

  useEffect(() => {
    if (step !== 3) return;
    
    // 스캔 라인 애니메이션
    let pos = 0;
    const scanInterval = setInterval(() => {
      pos = pos >= 95 ? 5 : pos + 0.5;
      setScanPosition(pos);
    }, 30);

    return () => clearInterval(scanInterval);
  }, [step]);

  useEffect(() => {
    if (analysisLog.length === 0) return;
    const lastLog = analysisLog[analysisLog.length - 1];
    
    // 단계별 마커 추가
    const markerPosition = (zone: string) => {
      if (zone === 'toe') return { x: 50, y: 22 };
      if (zone === 'upper') return { x: 65, y: 45 };
      if (zone === 'upper2') return { x: 50, y: 30 };
      if (zone === 'heel') return { x: 50, y: 75 };
      return { x: 50, y: 50 };
    };

    if (lastLog.marker) {
      const position = markerPosition(lastLog.marker.zone);
      setScanMarkers(prev => [...prev, { ...position, label: lastLog.marker!.label, type: lastLog.marker!.type }]);
    }
    if (lastLog.marker2) {
      const position = markerPosition(lastLog.marker2.zone);
      setScanMarkers(prev => [...prev, { ...position, label: lastLog.marker2!.label, type: lastLog.marker2!.type }]);
    }
    if (lastLog.marker || lastLog.marker2) return;

    if (lastLog.message.includes('앞코')) {
      setScanMarkers(prev => [...prev, { x: 50, y: 22, label: '앞코 확인', type: lastLog.message.includes('압박') ? 'warn' : 'ok' }]);
    }
    if (lastLog.message.includes('밑창')) {
      setScanMarkers(prev => [...prev, { x: 30, y: 80, label: '밑창 마모 확인', type: lastLog.message.includes('강') ? 'warn' : 'ok' }]);
    }
    if (lastLog.message.includes('발볼 팽창')) {
      const isWarn = lastLog.message.includes('감지됨');
      setScanMarkers(prev => [...prev, { x: 65, y: 45, label: isWarn ? '발볼 팽창 감지' : '발볼 정상', type: isWarn ? 'warn' : 'ok' }]);
    }
    if (lastLog.message.includes('발등')) {
      const isWarn = lastLog.message.includes('감지됨');
      setScanMarkers(prev => [...prev, { x: 50, y: 30, label: isWarn ? '발등 팽창 감지' : '발등 정상', type: isWarn ? 'warn' : 'ok' }]);
    }
    if (lastLog.message.includes('뒤꿈치')) {
      setScanMarkers(prev => [...prev, { x: 50, y: 70, label: '뒤꿈치 확인', type: 'ok' }]);
    }
  }, [analysisLog]);

  const getGrade = (score: number) => {
    if (score >= 90) return { label: '최적', color: '#1a7a5c' };
    if (score >= 75) return { label: '적합', color: '#2d7a3a' };
    if (score >= 60) return { label: '보통', color: '#b86a00' };
    if (score >= 40) return { label: '주의', color: '#b03030' };
    return { label: '비추천', color: '#888' };
  };

  const previewSrc = imagePreviews[activeImage] || imagePreviews.full || imagePreviews.side || imagePreviews.outsole || imagePreviews.heel;

  return (
    <div style={{ fontFamily: 'sans-serif', maxWidth: 480, margin: '0 auto', paddingBottom: 80, background: '#0a0a0a', minHeight: '100vh' }}>
      <div style={{ background: '#0f0f0f', padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, borderBottom: '1px solid #1a1a1a' }}>
        <div style={{ color: '#fff', fontWeight: 700, fontSize: 18, letterSpacing: '0.1em' }}>마실 <span style={{ fontWeight: 300, opacity: 0.4, fontSize: 12 }}>MASIL</span></div>
        <div style={{ color: '#444', fontSize: 11, letterSpacing: '0.08em' }}>FIT ANALYSIS</div>
      </div>

      {step === 1 && (
        <div style={{ padding: '28px 20px' }}>
          <div style={{ fontSize: 10, color: '#555', letterSpacing: '0.12em', marginBottom: 8 }}>STEP 1 / 3</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: '#fff', marginBottom: 6, lineHeight: 1.3 }}>어떤 신발을<br/>보세요?</div>
          <div style={{ fontSize: 13, color: '#555', marginBottom: 28 }}>신발을 선택하고 발 정보를 입력해주세요</div>

          <div style={{ background: '#141414', border: '1px solid #222', borderRadius: 14, padding: 20, marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: '#555', marginBottom: 8 }}>신발 선택 <span style={{ color: '#ff6b6b' }}>필수</span></div>
            <select 
              value={selectedProduct || ''} 
              onChange={(e) => setSelectedProduct(e.target.value)}
              style={{ width: '100%', padding: '11px 12px', borderRadius: 10, border: '1px solid #2a2a2a', background: '#1a1a1a', color: '#fff', fontSize: 13, cursor: 'pointer', fontFamily: 'sans-serif' }}
            >
              <option value="">신발을 선택하세요</option>
              <option value="CLASSY I">CLASSY I</option>
              <option value="CLASSY II">CLASSY II</option>
              <option value="CLASSY III">CLASSY III</option>
              <option value="QUITE">QUITE</option>
            </select>
          </div>

          <div style={{ background: '#141414', border: '1px solid #222', borderRadius: 14, padding: 20, marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: '#555', marginBottom: 4 }}>신던 신발 사진 <span style={{ color: '#999' }}>선택사항</span></div>
            <div style={{ fontSize: 11, color: '#333', marginBottom: 14 }}>있으면 AI가 마모 패턴을 직접 읽어요. 1장 이상 올려주세요.</div>
            
            {detectedShoe && detectedShoe !== 'undefined undefined' && (
              <div style={{ background: '#0d1f17', border: '1px solid #1a7a5c', borderRadius: 8, padding: '8px 12px', marginBottom: 12, fontSize: 12, color: '#1a7a5c' }}>
                ✓ {detectedShoe} 감지됨
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {imageSlots.map(slot => (
                <div key={slot.id}>
                  <div onClick={() => slotRefs[slot.id as keyof typeof slotRefs]?.current?.click()}
                    style={{ border: `1.5px dashed ${imagePreviews[slot.id] ? '#1a7a5c' : '#2a2a2a'}`, borderRadius: 10, height: 90, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', overflow: 'hidden', marginBottom: 4 }}>
                    {imagePreviews[slot.id]
                      ? <img src={imagePreviews[slot.id]!} alt={slot.label} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <div style={{ textAlign: 'center', color: '#333' }}>
                          <div style={{ fontSize: 20 }}>{slot.icon}</div>
                          <div style={{ fontSize: 10, marginTop: 3 }}>{slot.label}</div>
                        </div>}
                  </div>
                  <div style={{ fontSize: 10, color: '#333', textAlign: 'center' }}>{slot.desc}</div>
                  <input ref={slotRefs[slot.id as keyof typeof slotRefs]} type="file" accept="image/*"
                    onChange={(e) => handleSlotImage(slot.id, e)} style={{ display: 'none' }} />
                </div>
              ))}
            </div>
          </div>

          <div style={{ background: '#141414', border: '1px solid #222', borderRadius: 14, padding: 20, marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: '#555', marginBottom: 8 }}>평소 사이즈 (mm)</div>
            <div style={{ fontSize: 52, fontWeight: 700, textAlign: 'center', color: '#fff' }}>{size}<span style={{ fontSize: 18, fontWeight: 400, color: '#444' }}> mm</span></div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 10 }}>
              {[-10, -5, +5, +10].map(d => (
                <button key={d} onClick={() => setSize(s => Math.max(220, Math.min(310, s + d)))} style={{ width: 50, height: 50, borderRadius: '50%', border: '1px solid #2a2a2a', background: '#1a1a1a', color: '#aaa', fontSize: 12, cursor: 'pointer', fontWeight: 500 }}>{d > 0 ? `+${d}` : d}</button>
              ))}
            </div>
          </div>

          <div style={{ background: '#141414', border: '1px solid #222', borderRadius: 14, padding: 20, marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: '#555', marginBottom: 12 }}>발볼</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {[['narrow','슬림'],['regular','보통'],['wide','넓음']].map(([v,l]) => (
                <button key={v} onClick={() => setWidth(v)} style={{ flex: 1, padding: '11px 0', borderRadius: 10, border: `1px solid ${width===v?'#fff':'#2a2a2a'}`, background: width===v?'#fff':'#1a1a1a', color: width===v?'#000':'#666', cursor: 'pointer', fontSize: 13, fontWeight: width===v?600:400, transition: 'all 0.15s' }}>{l}</button>
              ))}
            </div>
          </div>

          <div style={{ background: '#141414', border: '1px solid #222', borderRadius: 14, padding: 20, marginBottom: 28 }}>
            <div style={{ fontSize: 11, color: '#555', marginBottom: 12 }}>발등</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {[['low','낮음'],['regular','보통'],['high','높음']].map(([v,l]) => (
                <button key={v} onClick={() => setInstep(v)} style={{ flex: 1, padding: '11px 0', borderRadius: 10, border: `1px solid ${instep===v?'#fff':'#2a2a2a'}`, background: instep===v?'#fff':'#1a1a1a', color: instep===v?'#000':'#666', cursor: 'pointer', fontSize: 13, fontWeight: instep===v?600:400, transition: 'all 0.15s' }}>{l}</button>
              ))}
            </div>
          </div>

          <button
            onClick={goToStep2}
            disabled={!selectedProduct || previewLoading}
            style={{
              width: '100%', height: 54,
              background: (!selectedProduct || previewLoading) ? '#333' : '#fff',
              color: (!selectedProduct || previewLoading) ? '#666' : '#000',
              border: 'none', borderRadius: 14, fontSize: 15, fontWeight: 600,
              cursor: (!selectedProduct || previewLoading) ? 'not-allowed' : 'pointer',
            }}
          >
            {previewLoading ? '사진 분석 중...' : '다음 →'}
          </button>
        </div>
      )}

      {step === 2 && (
        <div style={{ padding: '28px 20px' }}>
          <div style={{ fontSize: 10, color: '#555', letterSpacing: '0.12em', marginBottom: 8 }}>STEP 2 / 3</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: '#fff', marginBottom: 6, lineHeight: 1.3 }}>신던 신발에서<br/>불편했던 곳이 있나요?</div>
          <div style={{ fontSize: 13, color: '#555', marginBottom: 28 }}>복수 선택 가능합니다</div>

          {previewInsight && (
            <div style={{ background: '#0d1f17', border: '1px solid #1a7a5c', borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 12, color: '#1a7a5c', lineHeight: 1.5 }}>
              {previewInsight}
            </div>
          )}

          <div style={{ background: '#141414', border: '1px solid #222', borderRadius: 14, padding: 20, marginBottom: 28 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {orderedDiscomfortOptions.map(opt => {
                const priority = isPriorityOption(opt.value);
                const selected = discomforts.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    onClick={() => toggleDiscomfort(opt.value)}
                    style={{
                      padding: '9px 14px', borderRadius: 24,
                      border: `1px solid ${selected ? '#b03030' : priority ? '#1a7a5c' : '#2a2a2a'}`,
                      background: selected ? '#2a1010' : priority ? '#0d1f17' : '#1a1a1a',
                      color: selected ? '#ff6b6b' : priority ? '#4ade80' : '#666',
                      cursor: 'pointer', fontSize: 13, transition: 'all 0.15s',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
              <button onClick={() => setDiscomforts([])} style={{ padding: '9px 14px', borderRadius: 24, border: '1px solid #2a2a2a', background: '#1a1a1a', color: '#444', cursor: 'pointer', fontSize: 13 }}>불편 없었어요</button>
            </div>
          </div>

          <button onClick={analyze} style={{ width: '100%', height: 54, background: '#fff', color: '#000', border: 'none', borderRadius: 14, fontSize: 15, fontWeight: 600, cursor: 'pointer', marginBottom: 10 }}>분석하기 →</button>
          <button onClick={() => setStep(1)} style={{ width: '100%', height: 44, background: 'transparent', color: '#444', border: '1px solid #222', borderRadius: 14, fontSize: 14, cursor: 'pointer' }}>← 이전</button>
        </div>
      )}

      {step === 3 && (
        <div style={{ padding: '28px 20px' }}>
          <div style={{ fontSize: 10, color: '#555', letterSpacing: '0.12em', marginBottom: 8 }}>AI 분석 진행 중</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#fff', marginBottom: 24, lineHeight: 1.3 }}>신발을 정밀 분석하고 있어요</div>

          {previewSrc && (
            <div style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', marginBottom: 24, background: '#141414', border: '1px solid #222' }}>
              <img src={previewSrc} alt="shoe" style={{ width: '100%', display: 'block', opacity: 0.7 }} />
              
              {/* 스캔 라인 */}
              <div style={{
                position: 'absolute',
                left: 0, right: 0,
                height: 2,
                background: 'linear-gradient(90deg, transparent, #1a7a5c, #4ade80, #1a7a5c, transparent)',
                boxShadow: '0 0 12px #1a7a5c, 0 0 24px #1a7a5c44',
                top: `${scanPosition}%`,
                transition: 'top 0.1s linear',
                zIndex: 3
              }} />

              {/* 스캔 오버레이 */}
              <div style={{
                position: 'absolute',
                inset: 0,
                background: `linear-gradient(to bottom, rgba(10,10,10,0.1) ${scanPosition}%, rgba(26,122,92,0.05) ${scanPosition}%, rgba(10,10,10,0.3) 100%)`,
                zIndex: 2
              }} />

              {/* 분석 마커들 */}
              {scanMarkers.map((marker, i) => (
                <div key={i} style={{
                  position: 'absolute',
                  left: `${marker.x}%`,
                  top: `${marker.y}%`,
                  zIndex: 4,
                  transform: 'translate(-50%, -50%)',
                  animation: 'markerPop 0.3s ease'
                }}>
                  <div style={{
                    width: 8, height: 8, borderRadius: '50%',
                    background: marker.type === 'warn' ? '#f0a030' : marker.type === 'ok' ? '#1a7a5c' : '#666',
                    boxShadow: `0 0 8px ${marker.type === 'warn' ? '#f0a030' : '#1a7a5c'}`,
                    marginBottom: 4
                  }} />
                  <div style={{
                    background: 'rgba(0,0,0,0.85)',
                    border: `1px solid ${marker.type === 'warn' ? '#f0a030' : '#1a7a5c'}`,
                    borderRadius: 6,
                    padding: '3px 8px',
                    fontSize: 10,
                    color: marker.type === 'warn' ? '#f0a030' : '#1a7a5c',
                    whiteSpace: 'nowrap',
                    backdropFilter: 'blur(4px)'
                  }}>{marker.label}</div>
                </div>
              ))}

              {/* 코너 브라켓 */}
              {['topleft','topright','bottomleft','bottomright'].map(pos => (
                <div key={pos} style={{
                  position: 'absolute',
                  width: 16, height: 16,
                  borderColor: '#1a7a5c',
                  borderStyle: 'solid',
                  borderWidth: 0,
                  ...(pos === 'topleft' ? { top: 8, left: 8, borderTopWidth: 2, borderLeftWidth: 2 } :
                     pos === 'topright' ? { top: 8, right: 8, borderTopWidth: 2, borderRightWidth: 2 } :
                     pos === 'bottomleft' ? { bottom: 8, left: 8, borderBottomWidth: 2, borderLeftWidth: 2 } :
                     { bottom: 8, right: 8, borderBottomWidth: 2, borderRightWidth: 2 }),
                  zIndex: 4
                }} />
              ))}
            </div>
          )}

          {/* 진행률 바 */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, color: '#555' }}>분석 진행률</span>
              <span style={{ fontSize: 12, color: '#fff', fontWeight: 600 }}>{currentProgress}%</span>
            </div>
            <div style={{ width: '100%', height: 2, background: '#1a1a1a', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ width: `${currentProgress}%`, height: '100%', background: 'linear-gradient(90deg, #1a7a5c, #4ade80)', borderRadius: 2, transition: 'width 0.5s ease' }} />
            </div>
          </div>

          {/* 로그 메시지 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {analysisLog.map((log, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, animation: 'fadeIn 0.4s ease' }}>
                <div style={{ width: 18, height: 18, borderRadius: '50%', background: '#0d1f17', border: '1px solid #1a7a5c', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: '#1a7a5c', flexShrink: 0, marginTop: 2 }}>✓</div>
                <div style={{ fontSize: 13, color: i === analysisLog.length - 1 ? '#fff' : '#444', lineHeight: 1.5 }}>{log.message}</div>
              </div>
            ))}
            {currentProgress < 100 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 18, height: 18, borderRadius: '50%', border: '1.5px solid #1a7a5c', borderTopColor: 'transparent', animation: 'spin 0.8s linear infinite', flexShrink: 0 }} />
                <div style={{ fontSize: 13, color: '#333' }}>분석 중...</div>
              </div>
            )}
          </div>

          <style>{`
            @keyframes spin { to { transform: rotate(360deg); } }
            @keyframes fadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
            @keyframes markerPop { from { opacity: 0; transform: translate(-50%, -50%) scale(0.5); } to { opacity: 1; transform: translate(-50%, -50%) scale(1); } }
          `}</style>
        </div>
      )}

      {step === 4 && results && (
        <div style={{ padding: '28px 20px' }}>
          <div style={{ fontSize: 10, color: '#555', letterSpacing: '0.12em', marginBottom: 8 }}>분석 완료</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: '#fff', marginBottom: 20 }}>맞춤 핏 결과</div>

          {detectedShoe && detectedShoe !== 'undefined undefined' && (
            <div style={{ background: '#141414', border: '1px solid #2a2a2a', borderRadius: 12, padding: '12px 16px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ fontSize: 20 }}>👟</div>
              <div>
                <div style={{ fontSize: 11, color: '#555', marginBottom: 2 }}>감지된 신발</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#fff' }}>{detectedShoe}</div>
              </div>
            </div>
          )}

          {visionResult && (
            <div style={{ background: '#0d1f17', border: '1px solid #1a7a5c', borderRadius: 12, padding: '14px 16px', marginBottom: 20 }}>
              <div style={{ fontSize: 12, color: '#1a7a5c', fontWeight: 600, marginBottom: 10 }}>Vision AI 분석 결과</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {visionResult.outsole && (
                  <div style={{ fontSize: 12, color: '#555', display: 'flex', justifyContent: 'space-between' }}>
                    <span>외측 뒤꿈치 마모</span>
                    <span style={{ color: visionResult.outsole.outer_heel === '강' ? '#ff6b6b' : visionResult.outsole.outer_heel === '중' ? '#f0a030' : '#555' }}>{visionResult.outsole.outer_heel}</span>
                  </div>
                )}
                {visionResult.outsole && (
                  <div style={{ fontSize: 12, color: '#555', display: 'flex', justifyContent: 'space-between' }}>
                    <span>내측 뒤꿈치 마모</span>
                    <span style={{ color: visionResult.outsole.inner_heel === '강' ? '#ff6b6b' : '#555' }}>{visionResult.outsole.inner_heel}</span>
                  </div>
                )}
                {visionResult.upper && (
                  <div style={{ fontSize: 12, color: '#555', display: 'flex', justifyContent: 'space-between' }}>
                    <span>발볼 갑피 팽창</span>
                    <span style={{ color: visionResult.upper.width_bulge ? '#f0a030' : '#1a7a5c' }}>{visionResult.upper.width_bulge ? '감지됨' : '없음'}</span>
                  </div>
                )}
                {visionResult.upper && (
                  <div style={{ fontSize: 12, color: '#555', display: 'flex', justifyContent: 'space-between' }}>
                    <span>발등 갑피 팽창</span>
                    <span style={{ color: visionResult.upper.instep_bulge ? '#f0a030' : '#1a7a5c' }}>{visionResult.upper.instep_bulge ? '감지됨' : '없음'}</span>
                  </div>
                )}
                {visionResult.heel && (
                  <div style={{ fontSize: 12, color: '#555', display: 'flex', justifyContent: 'space-between' }}>
                    <span>뒤꿈치 컵 변형</span>
                    <span style={{ color: visionResult.heel.deformation !== '없음' ? '#f0a030' : '#1a7a5c' }}>{visionResult.heel.deformation}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {results.map((r: any, i: number) => {
            const grade = getGrade(r.total);
            return (
              <div key={r.product.id} style={{ background: '#141414', border: `${i===0?'1px solid #333':'1px solid #1a1a1a'}`, borderRadius: 16, marginBottom: 14, overflow: 'hidden' }}>
                <div style={{ padding: '16px' }}>
                  <span style={{ fontSize: 10, padding: '3px 10px', borderRadius: 20, background: i===0?'#fff':'#1a1a1a', color: i===0?'#000':'#444', fontWeight: 600 }}>{i===0?'최적 추천':'참고 추천'}</span>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 12 }}>
                    <div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>{r.product.name}</div>
                      <div style={{ fontSize: 11, color: '#444', marginTop: 2 }}>추천 사이즈</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 28, fontWeight: 700, color: '#fff' }}>{r.recSize}</div>
                      <div style={{ fontSize: 11, color: '#444' }}>mm</div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '14px 0' }}>
                    <div style={{ width: 46, height: 46, borderRadius: '50%', background: grade.color+'22', border: `1px solid ${grade.color}44`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 700, color: grade.color, flexShrink: 0 }}>{r.total}</div>
                    <div style={{ fontSize: 13, color: '#666', lineHeight: 1.5 }}><strong style={{ color: grade.color }}>{grade.label}</strong><br/>{r.total>=90?'처음부터 편안하게 신으실 수 있습니다':r.total>=75?'1–2주 적응 후 편안해집니다':r.total>=60?'특정 부위 주의가 필요합니다':'반사이즈 업을 고려하세요'}</div>
                  </div>

                  {[['발볼 여유',r.scores.width],['발등 공간',r.scores.instep],['앞코 여유',r.scores.toe],['뒤꿈치',r.scores.heel]].map(([label,score]:any) => (
                    <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7 }}>
                      <div style={{ fontSize: 11, color: '#444', width: 58, flexShrink: 0 }}>{label}</div>
                      <div style={{ flex: 1, height: 3, background: '#222', borderRadius: 2, overflow: 'hidden' }}>
                        <div style={{ width: `${score}%`, height: '100%', background: score>=75?'#1a7a5c':score>=55?'#b86a00':'#b03030', borderRadius: 2, transition: 'width 0.8s ease' }} />
                      </div>
                      <div style={{ fontSize: 11, color: '#444', width: 30, textAlign: 'right' }}>{score}%</div>
                    </div>
                  ))}

                  <div style={{ borderTop: '1px solid #1a1a1a', paddingTop: 12, marginTop: 14 }}>
                    {r.reasons.slice(0,3).map((reason:any, j:number) => (
                      <div key={j} style={{ display: 'flex', gap: 8, marginBottom: 7 }}>
                        <div style={{ width: 16, height: 16, borderRadius: '50%', background: reason.type==='ok'?'#0d1f17':'#1f1000', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, color: reason.type==='ok'?'#1a7a5c':'#b86a00', flexShrink: 0, marginTop: 2 }}>{reason.type==='ok'?'✓':'!'}</div>
                        <div style={{ fontSize: 12, color: '#555', lineHeight: 1.5 }}>{reason.text}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
          {/* 채팅 섹션 */}
          <div style={{ background: '#141414', border: '1px solid #222', borderRadius: 14, padding: 16, marginTop: 8, marginBottom: 14 }}>
            <div style={{ fontSize: 11, color: '#555', marginBottom: 12 }}>결과가 다르다면 말씀해주세요</div>

            {/* 채팅 메시지 */}
            {chatMessages.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                {chatMessages.map((msg, i) => (
                  <div key={i} style={{
                    display: 'flex',
                    justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start'
                  }}>
                    <div style={{
                      maxWidth: '80%',
                      padding: '8px 12px',
                      borderRadius: msg.role === 'user' ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
                      background: msg.role === 'user' ? '#fff' : '#1a1a1a',
                      color: msg.role === 'user' ? '#000' : '#aaa',
                      fontSize: 13,
                      lineHeight: 1.5
                    }}>{msg.text}</div>
                  </div>
                ))}
                {chatLoading && (
                  <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                    <div style={{ padding: '8px 12px', borderRadius: '12px 12px 12px 2px', background: '#1a1a1a', color: '#555', fontSize: 13 }}>분석 중...</div>
                  </div>
                )}
              </div>
            )}

            {/* 입력창 */}
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                value={chatInput}
                onChange={e => setChatInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && sendChat()}
                placeholder="예: 이 신발 아니에요, 나이키 에어포스예요"
                style={{
                  flex: 1, height: 42, background: '#0a0a0a', border: '1px solid #2a2a2a',
                  borderRadius: 10, padding: '0 12px', color: '#fff', fontSize: 13,
                  outline: 'none', fontFamily: 'sans-serif'
                }}
              />
              <button onClick={sendChat} style={{
                width: 42, height: 42, background: '#fff', border: 'none',
                borderRadius: 10, cursor: 'pointer', fontSize: 16
              }}>→</button>
            </div>
          </div>
          <button onClick={() => { setStep(1); setSelectedProduct(null); setResults(null); setImages({ full: null, side: null, outsole: null, heel: null }); setImagePreviews({ full: null, side: null, outsole: null, heel: null }); setDetectedShoe(null); setActiveImage('full'); setChatInput(''); setChatMessages([]); setChatLoading(false); setDiscomforts([]); setAnalysisLog([]); setCurrentProgress(0); setPreviewHints(null); setPreviewInsight(null); setVisionResult(null); }} style={{ width: '100%', height: 44, background: 'transparent', color: '#444', border: '1px solid #222', borderRadius: 14, fontSize: 14, cursor: 'pointer', marginTop: 8 }}>다시 분석하기</button>
        </div>
      )}
    </div>
  );
}
