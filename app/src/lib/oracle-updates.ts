import { parseAccumulatorUpdateData, parsePriceFeedMessage, sliceAccumulatorUpdateData } from "@pythnetwork/price-service-sdk";

export function freshUpdateBatches(payloads: string[], due: ReadonlyMap<string, number>, now: number) {
  const batches: string[] = [];
  const seen = new Set<string>();
  for (const payload of payloads) {
    const data = Buffer.from(payload, "base64");
    const { updates } = parseAccumulatorUpdateData(data);
    let start = 0;
    for (let index = 0; index <= updates.length; index++) {
      if (index < updates.length) {
        const feed = parsePriceFeedMessage(updates[index].message);
        const id = feed.feedId.toString("hex");
        const last = due.get(id);
        const published = feed.publishTime.toNumber();
        const price = feed.price.fromTwos(64);
        if (last !== undefined && !seen.has(id) && published > last &&
            published <= now + 2 && now - published <= 20 &&
            price.gtn(0) && feed.confidence.muln(200).lte(price)) {
          seen.add(id);
          continue;
        }
      }
      if (index > start) batches.push(sliceAccumulatorUpdateData(data, start, index).toString("base64"));
      start = index + 1;
    }
  }
  return batches;
}
