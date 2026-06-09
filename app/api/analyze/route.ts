import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const fullImage = formData.get('full') as File | null;
  const sideImage = formData.get('side') as File | null;
  const outsoleImage = formData.get('outsole') as File | null;
  const heelImage = formData.get('heel') as File | null;
  const primaryImage = fullImage || sideImage || outsoleImage || heelImage;
  const primaryImageKey = fullImage ? 'full' : sideImage ? 'side' : outsoleImage ? 'outsole' : heelImage ? 'heel' : null;
  const discomforts = JSON.parse(formData.get('discomforts') as string || '[]');
  const size = parseInt(formData.get('size') as string || '265');
  const width = formData.get('width') as string || 'regular';
  const instep = formData.get('instep') as string || 'regular';
  const selectedProduct = formData.get('selectedProduct') as string || '';

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: object) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      };

      try {
        let visionResult = null;
        let inferredWidth = width;
        let inferredInstep = instep;
        let detectedShoe: string | null = null;

        if (primaryImage) {
          const toBase64 = async (file: File) => Buffer.from(await file.arrayBuffer()).toString('base64');
          const selectImage = (candidates: Array<[string, File | null]>) => {
            const found = candidates.find(([, file]) => file);
            return found ? { key: found[0], file: found[1] as File } : { key: primaryImageKey || 'full', file: primaryImage };
          };
          const brandImg = selectImage([['full', fullImage], ['side', sideImage], ['outsole', outsoleImage], ['heel', heelImage]]);
          const toeImg = selectImage([['full', fullImage], ['side', sideImage], ['outsole', outsoleImage], ['heel', heelImage]]);
          const upperImg = selectImage([['side', sideImage], ['full', fullImage], ['outsole', outsoleImage], ['heel', heelImage]]);
          const outsoleImg = selectImage([['outsole', outsoleImage], ['full', fullImage], ['side', sideImage], ['heel', heelImage]]);
          const heelImg = selectImage([['heel', heelImage], ['outsole', outsoleImage], ['full', fullImage], ['side', sideImage]]);
          const brandBase64 = await toBase64(brandImg.file);
          const toeBase64 = await toBase64(toeImg.file);
          const upperBase64 = await toBase64(upperImg.file);
          const outsoleBase64 = await toBase64(outsoleImg.file);
          const heelBase64 = await toBase64(heelImg.file);

          // 브랜드·모델 인식
          send({ step: 0, message: '🔎 신발 브랜드와 모델을 인식하고 있어요', progress: 8, activeImage: brandImg.key });

          const brandRes = await openai.chat.completions.create({
            model: 'gpt-4o',
            max_tokens: 100,
            messages: [{ role: 'user', content: [
              { type: 'text', text: `이 신발을 보고 아래 JSON으로만 답해줘.

규칙:
- brand: 로고나 디자인으로 확실히 알 수 있으면 브랜드명. 모르면 null.
- model: 모델명을 확실히 알면 모델명. 모르면 null.
- style_comment: 신발을 보고 자연스러운 한국어로 한 문장. 예시처럼 써줘.
  좋은 예시: "깔끔한 더비 슈즈를 신고 계시는군요", "클래식한 블랙 레더 구두네요", "캐주얼한 캔버스 스니커즈를 신고 계시네요"
  나쁜 예시: "RADIO EVA 포멀 가죽 구두", "알수없음 신발"

{
  "brand": "브랜드명 또는 null",
  "model": "모델명 또는 null",
  "style_comment": "자연스러운 한국어 한 문장"
}` },
              { type: 'image_url', image_url: { url: `data:${brandImg.file.type};base64,${brandBase64}` } }
            ]}]
          });

          let brandResult: any = {};
          try { brandResult = JSON.parse(brandRes.choices[0].message.content?.replace(/```json|```/g,'').trim() || '{}'); } catch {}

          detectedShoe = brandResult.brand && brandResult.model
            ? `${brandResult.brand} ${brandResult.model}`
            : brandResult.brand
              ? brandResult.brand
              : brandResult.style_comment || null;

          const shoeComment = brandResult.style_comment
            ? `${brandResult.style_comment} 자세히 분석해볼게요.`
            : '신발을 확인했어요. 분석을 시작할게요.';

          send({ 
            step: 0, 
            message: shoeComment,
            progress: 15, 
            detectedShoe,
            activeImage: brandImg.key
          });
          await new Promise(r => setTimeout(r, 600));

          // 영역 1: 앞코 분석
          send({ step: 1, message: '👟 앞코 영역을 분석하고 있어요', progress: 20, scanZone: 'toe', activeImage: toeImg.key });
          await new Promise(r => setTimeout(r, 500));

          const toeRes = await openai.chat.completions.create({
            model: 'gpt-4o',
            max_tokens: 150,
            messages: [{ role: 'user', content: [
              { type: 'text', text: `이 신발 사진에서 앞코(toe box) 부분만 집중해서 분석해줘. JSON으로만 답해:
{
  "toe_crease": true,
  "toe_pressure": "없음|약|중|강",
  "toe_shape": "둥글음|보통|슬림",
  "comment": "앞코 상태 한 문장 한글 코멘트"
}` },
              { type: 'image_url', image_url: { url: `data:${toeImg.file.type};base64,${toeBase64}` } }
            ]}]
          });

          let toeResult: any = {};
          try { toeResult = JSON.parse(toeRes.choices[0].message.content?.replace(/```json|```/g,'').trim() || '{}'); } catch {}

          send({
            step: 1,
            message: `앞코 분석 완료 — ${toeResult.comment || '앞코 형태 확인됨'}`,
            progress: 32,
            scanZone: 'toe',
            activeImage: toeImg.key,
            marker: { zone: 'toe', label: toeResult.toe_pressure && toeResult.toe_pressure !== '없음' ? `앞코 압박 ${toeResult.toe_pressure}` : '앞코 정상', type: toeResult.toe_pressure && toeResult.toe_pressure !== '없음' ? 'warn' : 'ok' }
          });
          await new Promise(r => setTimeout(r, 800));

          // 영역 2: 발볼·갑피 분석
          send({ step: 2, message: '🔍 발볼·갑피 영역을 분석하고 있어요', progress: 42, scanZone: 'upper', activeImage: upperImg.key });
          await new Promise(r => setTimeout(r, 500));

          const upperRes = await openai.chat.completions.create({
            model: 'gpt-4o',
            max_tokens: 150,
            messages: [{ role: 'user', content: [
              { type: 'text', text: `이 신발 사진에서 발볼과 갑피(upper) 측면 부분만 집중해서 분석해줘. JSON으로만 답해:
{
  "width_bulge": true,
  "instep_bulge": false,
  "pinky_bulge": false,
  "crease_direction": "없음|내측|외측",
  "comment": "갑피 상태 한 문장 한글 코멘트"
}` },
              { type: 'image_url', image_url: { url: `data:${upperImg.file.type};base64,${upperBase64}` } }
            ]}]
          });

          let upperResult: any = {};
          try { upperResult = JSON.parse(upperRes.choices[0].message.content?.replace(/```json|```/g,'').trim() || '{}'); } catch {}

          if (upperResult.width_bulge) inferredWidth = 'wide';
          if (upperResult.instep_bulge) inferredInstep = 'high';

          send({
            step: 2,
            message: `발볼·갑피 분석 완료 — ${upperResult.comment || '갑피 상태 확인됨'}`,
            progress: 60,
            scanZone: 'upper',
            activeImage: upperImg.key,
            marker: { zone: 'upper', label: upperResult.width_bulge ? '발볼 팽창 감지' : '발볼 정상', type: upperResult.width_bulge ? 'warn' : 'ok' },
            marker2: upperResult.instep_bulge ? { zone: 'upper2', label: '발등 팽창 감지', type: 'warn' } : null
          });
          await new Promise(r => setTimeout(r, 800));

          // 영역 3: 뒤꿈치·밑창 분석
          send({ step: 3, message: '🦶 뒤꿈치·밑창 영역을 분석하고 있어요', progress: 68, scanZone: 'heel', activeImage: outsoleImg.key });
          await new Promise(r => setTimeout(r, 500));

          const heelRes = await openai.chat.completions.create({
            model: 'gpt-4o',
            max_tokens: 150,
            messages: [{ role: 'user', content: [
              { type: 'text', text: `첫 번째 이미지는 밑창 분석용이고, 두 번째 이미지는 뒤꿈치 컵 분석용이야. 밑창 마모와 뒤꿈치 변형을 각각 집중해서 분석해줘. JSON으로만 답해:
{
  "outer_heel_wear": "없음|약|중|강",
  "inner_heel_wear": "없음|약|중|강",
  "heel_counter_deform": "없음|내측|외측|전체",
  "outsole_wear_pattern": "균등|외측|내측|앞꿈치",
  "confidence": "높음|중간|낮음",
  "comment": "밑창 상태 한 문장 한글 코멘트"
}` },
              { type: 'image_url', image_url: { url: `data:${outsoleImg.file.type};base64,${outsoleBase64}` } },
              { type: 'image_url', image_url: { url: `data:${heelImg.file.type};base64,${heelBase64}` } }
            ]}]
          });

          let heelResult: any = {};
          try { heelResult = JSON.parse(heelRes.choices[0].message.content?.replace(/```json|```/g,'').trim() || '{}'); } catch {}

          send({
            step: 3,
            message: `뒤꿈치·밑창 분석 완료 — ${heelResult.comment || '밑창 상태 확인됨'}`,
            progress: 80,
            scanZone: 'heel',
            activeImage: outsoleImg.key,
            marker: { zone: 'heel', label: heelResult.outer_heel_wear && heelResult.outer_heel_wear !== '없음' ? `외측 마모 ${heelResult.outer_heel_wear}` : '밑창 정상', type: heelResult.outer_heel_wear && heelResult.outer_heel_wear !== '없음' ? 'warn' : 'ok' }
          });
          await new Promise(r => setTimeout(r, 800));

          send({
            step: 3,
            message: `뒤꿈치 분석 완료 — 변형: ${heelResult.heel_counter_deform || '없음'}`,
            progress: 83,
            scanZone: 'heel',
            activeImage: heelImg.key,
            marker: { zone: 'heel', label: heelResult.heel_counter_deform && heelResult.heel_counter_deform !== '없음' ? `뒤꿈치 ${heelResult.heel_counter_deform} 변형` : '뒤꿈치 정상', type: heelResult.heel_counter_deform && heelResult.heel_counter_deform !== '없음' ? 'warn' : 'ok' }
          });
          await new Promise(r => setTimeout(r, 400));

          visionResult = { toe: toeResult, upper: upperResult, heel: heelResult, brand: brandResult };

          // 역추론
          send({ step: 4, message: '🧠 마모 패턴으로 발 특성을 역추론하고 있어요', progress: 87, activeImage: heelImg.key });
          await new Promise(r => setTimeout(r, 1000));
          send({ step: 4, message: `💡 발 특성 추론 완료 — 발볼 ${inferredWidth === 'wide' ? '넓음' : inferredWidth === 'narrow' ? '슬림' : '보통'}, 발등 ${inferredInstep === 'high' ? '높음' : '보통'}`, progress: 93, activeImage: heelImg.key });
          await new Promise(r => setTimeout(r, 600));

        } else {
          send({ step: 1, message: '📋 착화 경험 데이터를 분석하고 있어요', progress: 30 });
          await new Promise(r => setTimeout(r, 800));
          send({ step: 2, message: '🧠 발 특성을 추론하고 있어요', progress: 65 });
          await new Promise(r => setTimeout(r, 800));
          send({ step: 3, message: '⚖️ 핏 적합도를 계산하고 있어요', progress: 85 });
          await new Promise(r => setTimeout(r, 600));
        }

        send({ step: 5, message: '⚖️ 레디카르 제품과 핏 적합도를 계산하고 있어요', progress: 96, activeImage: primaryImageKey });
        await new Promise(r => setTimeout(r, 400));

        const footProfile = { size, width: inferredWidth, instep: inferredInstep, discomforts };
        const results = getProducts().map(p => calculateFitScore(p, footProfile)).sort((a, b) => b.total - a.total);

        send({ step: 5, message: '✅ 분석 완료', progress: 100, done: true, results, visionResult, footProfile, detectedShoe, activeImage: primaryImageKey });

      } catch (err) {
        console.error(err);
        send({ error: '분석 중 오류가 발생했습니다' });
      } finally {
        controller.close();
      }
    }
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    }
  });
}

function getProducts() {
  return [
    { id: 'classy-1', name: 'CLASSY I', widthType: 'wide', instepType: 'high', toeType: 'round', heelType: 'firm' },
    { id: 'classy-2', name: 'CLASSY II', widthType: 'regular', instepType: 'regular', toeType: 'round', heelType: 'firm' },
    { id: 'quite', name: 'QUITE', widthType: 'narrow', instepType: 'low', toeType: 'slim', heelType: 'snug' }
  ];
}

function calculateFitScore(product: any, profile: any) {
  const wMap: any = { narrow: 0, regular: 1, wide: 2 };
  const iMap: any = { low: 0, regular: 1, high: 2 };
  const wDiff = wMap[product.widthType] - wMap[profile.width];
  const iDiff = iMap[product.instepType] - iMap[profile.instep];

  let widthScore = wDiff >= 1 ? 92 : wDiff === 0 ? 80 : wDiff === -1 ? 52 : 28;
  let instepScore = iDiff >= 1 ? 90 : iDiff === 0 ? 80 : iDiff === -1 ? 50 : 26;
  let toeScore = 78;
  let heelScore = 78;

  if (profile.discomforts.includes('width-tight') && wDiff < 1) widthScore -= 22;
  if (profile.discomforts.includes('instep-tight') && iDiff < 1) instepScore -= 22;
  if (profile.discomforts.includes('toe-tight') && product.toeType === 'slim') toeScore = 40;
  if (profile.discomforts.includes('heel-slip') && product.heelType === 'snug') heelScore = 90;

  widthScore = Math.max(10, Math.min(100, widthScore));
  instepScore = Math.max(10, Math.min(100, instepScore));

  const total = Math.round(widthScore * 0.30 + instepScore * 0.25 + toeScore * 0.25 + heelScore * 0.20);
  let recSize = profile.size;
  if (profile.discomforts.includes('toe-long')) recSize += 5;
  if (profile.discomforts.includes('overall-loose')) recSize -= 5;

  const reasons: any[] = [];
  if (widthScore >= 80) reasons.push({ type: 'ok', text: '발볼 여유가 충분해 압박 없이 착화됩니다' });
  else reasons.push({ type: 'warn', text: '발볼이 조여 초기에 불편할 수 있습니다' });
  if (instepScore >= 80) reasons.push({ type: 'ok', text: '발등 공간이 넉넉합니다' });
  else reasons.push({ type: 'warn', text: '발등이 높은 유형에는 조임이 생길 수 있습니다' });
  reasons.push({ type: 'ok', text: '국산 소가죽으로 착용할수록 발에 맞게 길들여집니다' });

  return { product, total, scores: { width: widthScore, instep: instepScore, toe: toeScore, heel: heelScore }, recSize, reasons };
}
