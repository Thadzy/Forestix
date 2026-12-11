import { and, asc, count, eq, gt, inArray, isNotNull, ne } from "drizzle-orm";
import { landReviewTypes } from "../src/shared/review";
import { createDatabase } from "../src/server/db/client";
import { anomalyCases, mlAnalysisResults, plots } from "../src/server/db/schema";
import { localDataDir } from "./target";

async function seedReviewPrecondition() {
  if (process.env.DATABASE_URL !== "" || process.env.PGLITE_DATA_DIR !== localDataDir) {
    throw new Error("The E2E fixture requires the isolated database for this port");
  }

  const { db, close } = createDatabase();
  try {
    const multiCasePlots = db.select({ id: anomalyCases.plotId }).from(anomalyCases)
      .where(eq(anomalyCases.status, "NEW")).groupBy(anomalyCases.plotId).having(gt(count(), 1));
    const landCasePlots = db.select({ id: anomalyCases.plotId }).from(anomalyCases)
      .where(and(eq(anomalyCases.status, "NEW"), inArray(anomalyCases.type, landReviewTypes)));
    const [plot] = await db.select({ id: plots.id }).from(plots)
      .innerJoin(mlAnalysisResults, and(eq(mlAnalysisResults.plotId, plots.id), isNotNull(mlAnalysisResults.modelStatus)))
      .where(and(inArray(plots.id, multiCasePlots), inArray(plots.id, landCasePlots), ne(plots.procurementEligibility, "ELIGIBLE")))
      .orderBy(asc(plots.code)).limit(1);
    if (!plot) throw new Error("Seed must contain a non-eligible model plot with an open land case and sibling for QA-24");
    await db.update(plots).set({ investigationStatus: "IN_REVIEW" }).where(eq(plots.id, plot.id));
  } finally {
    await close();
  }
}

seedReviewPrecondition().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "E2E fixture setup failed");
  process.exitCode = 1;
});
