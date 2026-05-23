import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";

const client = new Anthropic();

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("image") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No image provided" }, { status: 400 });
    }

    const buffer = await file.arrayBuffer();
    const base64 = Buffer.from(buffer).toString("base64");
    const mediaType = (file.type || "image/jpeg") as
      | "image/jpeg"
      | "image/png"
      | "image/gif"
      | "image/webp";

    const message = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1024,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: mediaType,
                data: base64,
              },
            },
            {
              type: "text",
              text: `Analyze this receipt image and extract the following information. Respond ONLY with a valid JSON object, no markdown, no explanation.

{
  "date": "YYYY-MM-DD or empty string if not found",
  "merchant": "store or restaurant name, or empty string",
  "total": number or null (the final total amount charged, as a number),
  "category": "one of: Food & Dining, Travel, Shopping, Entertainment, Healthcare, Office Supplies, Utilities, Gas & Auto, Other",
  "cardLastFour": "last 4 digits of credit card if visible on receipt, or empty string"
}

If the image is not a receipt, return all fields as empty/null.`,
            },
          ],
        },
      ],
    });

    const text =
      message.content[0].type === "text" ? message.content[0].text : "";

    let data;
    try {
      data = JSON.parse(text);
    } catch {
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        data = JSON.parse(match[0]);
      } else {
        throw new Error("Could not parse Claude response as JSON");
      }
    }

    return NextResponse.json(data);
  } catch (err) {
    console.error("process-receipt error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Processing failed" },
      { status: 500 }
    );
  }
}
