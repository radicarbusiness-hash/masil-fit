import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';
import productsData from '../../../products.json';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const message = formData.get('message') as string;
    const currentShoe = formData.get('currentShoe') as string;
    const history = JSON.parse(formData.get('history') as string || '[]');
    const image = formData.get('image') as File | null;

    const productsInfo = Object.entries(productsData).map(([name, data]: [string, any]) => `
[${name}]
- 앞코: ${data.toe_shape}, 볼륨 ${data.toe_volume}
- 발볼: ${data.width}
- 발등: ${data.instep}  
- 뒤꿈치 고정감: ${data.heel_grip}
- 사이즈 경향: ${data.size_recommendation}
- CS 핵심: ${data.cs_note}
- 잘 맞는 발: ${data.good_for.join(', ')}
- 주의 발 유형: ${data.caution.join(', ')}
`).join('\n');

    const systemPrompt = `너는 15년 경력의 신발 전문 MD야. 레디카르(RADICAR) 브랜드 전문가로, 아래 제품 데이터를 완벽하게 숙지하고 있어.

=== 레디카르 제품 데이터 ===
${productsInfo}

=== 주요 브랜드 라스트 참고 데이터 ===
- 나이키 에어포스1: 발볼 넓음, 발등 보통, 앞코 둥글음
- 나이키 덩크: 발볼 보통, 발등 낮음, 사이즈 작게 나옴
- 아디다스 삼바/스탠스미스: 발볼 좁음, 발등 낮음, 슬림한 핏
- 컨버스 척테일러: 발볼 좁음, 발등 낮음, 반업 권장
- 뉴발란스 990/992: 발볼 넓음, 발등 높음, 넉넉한 핏
- FILA 디스럽터: 발볼 넓음, 발등 보통, 앞코 넓음
- 닥터마틴: 발볼 보통~넓음, 발등 높음, 초기 딱딱함

현재 분석된 신발: ${currentShoe || '알수없음'}

=== 응대 규칙 ===
- 절대로 위 4개 제품(CLASSY I, CLASSY II, CLASSY III, QUITE) 외의 레디카르 제품명을 만들지 마.
- 고객이 신발을 정정하면 "아, [신발명]이시군요!" 하고 자연스럽게 받아줘.
- 그 신발 라스트 특성으로 발 유형 파악 후 레디카르 제품 추천해줘.
- 사이즈 추천할 때 cs_note 내용 반영해줘.
- 2-3문장으로 짧고 자연스럽게. 전문가답되 친근하게.
- 반드시 한국어로.`;

    // messages 배열 구성
    const messages: any[] = [
      { role: 'system', content: systemPrompt }
    ];

    // 이전 대화 히스토리 추가
    history.slice(0, -1).forEach((msg: any) => {
      messages.push({
        role: msg.role === 'user' ? 'user' : 'assistant',
        content: msg.text
      });
    });

    // 현재 메시지 (이미지 포함)
    const currentContent: any[] = [];
    if (image) {
      const bytes = await image.arrayBuffer();
      const base64 = Buffer.from(bytes).toString('base64');
      currentContent.push({
        type: 'image_url',
        image_url: { url: `data:${image.type};base64,${base64}` }
      });
    }
    currentContent.push({ type: 'text', text: message });
    messages.push({ role: 'user', content: currentContent });

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 300,
      messages
    });

    const reply = response.choices[0].message.content || '';

    // 신발 정정 감지
    let newShoe = null;
    const shoeKeywords = ['나이키', '아디다스', '뉴발란스', '아식스', '살로몬', '컨버스', '반스', '호카', '온러닝', '필라', '푸마'];
    for (const keyword of shoeKeywords) {
      if (message.includes(keyword)) {
        newShoe = message;
        break;
      }
    }

    return NextResponse.json({ reply, newShoe });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ reply: '오류가 발생했어요. 다시 시도해주세요.' }, { status: 500 });
  }
}
