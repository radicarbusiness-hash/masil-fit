import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

function parseJson(content: string | null | undefined) {
  try {
    return JSON.parse(content?.replace(/```json|```/g, '').trim() || '{}');
  } catch {
    return {};
  }
}

function isHeelWear(level?: string) {
  return !!level && level !== '없음';
}

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const fullImage = formData.get('full') as File | null;
  const sideImage = formData.get('side') as File | null;
  const outsoleImage = formData.get('outsole') as File | null;
  const heelImage = formData.get('heel') as File | null;
  const primaryImage = fullImage || sideImage || outsoleImage || heelImage;

  if (!primaryImage) {
    return NextResponse.json({
      hints: { widthBulge: false, instepBulge: false, heelWear: false },
    });
  }

  const toBase64 = async (file: File) =>
    Buffer.from(await file.arrayBuffer()).toString('base64');

  const selectImage = (candidates: Array<[string, File | null]>) => {
    const found = candidates.find(([, file]) => file);
    return found ? found[1] as File : primaryImage;
  };

  const brandImg = selectImage([
    ['full', fullImage],
    ['side', sideImage],
    ['outsole', outsoleImage],
    ['heel', heelImage],
  ]);
  const upperImg = selectImage([
    ['side', sideImage],
    ['full', fullImage],
    ['outsole', outsoleImage],
    ['heel', heelImage],
  ]);
  const outsoleImg = selectImage([
    ['outsole', outsoleImage],
    ['full', fullImage],
    ['side', sideImage],
    ['heel', heelImage],
  ]);
  const heelImg = selectImage([
    ['heel', heelImage],
    ['outsole', outsoleImage],
    ['full', fullImage],
    ['side', sideImage],
  ]);

  try {
    const tasks: Promise<void>[] = [];
    let widthBulge = false;
    let instepBulge = false;
    let heelWear = false;
    let detectedShoe: string | null = null;
    const messages: string[] = [];

    tasks.push(
      (async () => {
        const base64 = await toBase64(brandImg);
        const brandRes = await openai.chat.completions.create({
          model: 'gpt-4o',
          max_tokens: 100,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `이 신발을 보고 JSON으로만 답해줘.
{
  "brand": "브랜드명 또는 null",
  "model": "모델명 또는 null",
  "style_comment": "자연스러운 한국어 한 문장"
}`,
                },
                {
                  type: 'image_url',
                  image_url: { url: `data:${brandImg.type};base64,${base64}` },
                },
              ],
            },
          ],
        });
        const brand = parseJson(brandRes.choices[0].message.content);
        detectedShoe =
          brand.brand && brand.model
            ? `${brand.brand} ${brand.model}`
            : brand.brand || brand.style_comment || null;
        if (brand.style_comment) messages.push(brand.style_comment);
      })()
    );

    tasks.push(
      (async () => {
        const base64 = await toBase64(upperImg);
        const upperRes = await openai.chat.completions.create({
          model: 'gpt-4o',
          max_tokens: 120,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `발볼·갑피만 분석해 JSON으로만 답해줘.
{
  "width_bulge": true,
  "instep_bulge": false,
  "comment": "한 문장 한글"
}`,
                },
                {
                  type: 'image_url',
                  image_url: { url: `data:${upperImg.type};base64,${base64}` },
                },
              ],
            },
          ],
        });
        const upper = parseJson(upperRes.choices[0].message.content);
        widthBulge = !!upper.width_bulge;
        instepBulge = !!upper.instep_bulge;
        if (widthBulge) messages.push('발볼 갑피 팽창이 감지됐어요');
        if (instepBulge) messages.push('발등 갑피 팽창이 감지됐어요');
      })()
    );

    tasks.push(
        (async () => {
          const outsoleBase64 = await toBase64(outsoleImg);
          const heelBase64 = await toBase64(heelImg);
          const heelRes = await openai.chat.completions.create({
            model: 'gpt-4o',
            max_tokens: 120,
            messages: [
              {
                role: 'user',
                content: [
                  {
                    type: 'text',
                    text: `밑창·뒤꿈치 마모만 분석해 JSON으로만 답해줘.
{
  "outer_heel_wear": "없음|약|중|강",
  "inner_heel_wear": "없음|약|중|강",
  "heel_counter_deform": "없음|내측|외측|전체",
  "comment": "한 문장 한글"
}`,
                  },
                  {
                    type: 'image_url',
                    image_url: {
                      url: `data:${outsoleImg.type};base64,${outsoleBase64}`,
                    },
                  },
                  {
                    type: 'image_url',
                    image_url: {
                      url: `data:${heelImg.type};base64,${heelBase64}`,
                    },
                  },
                ],
              },
            ],
          });
          const heel = parseJson(heelRes.choices[0].message.content);
          heelWear =
            isHeelWear(heel.outer_heel_wear) ||
            isHeelWear(heel.inner_heel_wear) ||
            (!!heel.heel_counter_deform && heel.heel_counter_deform !== '없음');
          if (heelWear) messages.push('뒤꿈치·밑창 마모 패턴이 감지됐어요');
        })()
    );

    await Promise.all(tasks);

    return NextResponse.json({
      hints: { widthBulge, instepBulge, heelWear },
      detectedShoe,
      insight:
        messages.length > 0
          ? messages.join('. ') + '. 맞춤 질문 순서를 준비했어요.'
          : null,
    });
  } catch (err) {
    console.error(err);
    return NextResponse.json(
      { error: '사진 미리 분석에 실패했습니다', hints: { widthBulge: false, instepBulge: false, heelWear: false } },
      { status: 500 }
    );
  }
}
