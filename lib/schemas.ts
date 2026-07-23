import { z } from "zod";

// 1-5 for button skills; slider skills store 1-10 raw.
const scoreValue = z.number().int().min(1).max(10);

// category -> skill -> 1..5
export const scoresMapSchema = z.record(z.string(), z.record(z.string(), scoreValue));

export const playerCreateSchema = z
  .object({
    jerseyNumber: z.string().trim().nullable(),
    name: z.string().trim().nullable(),
    playerType: z.enum(["position", "pitcher"]),
    createdBy: z.string().min(1),
    mergedInto: z.null(),
  })
  .refine((p) => (p.jerseyNumber ?? "") !== "" || (p.name ?? "") !== "", {
    message: "At least one of jerseyNumber or name is required",
  });

export const renamePlayerRequestSchema = z
  .object({
    teamId: z.string().min(1),
    playerId: z.string().min(1),
    jerseyNumber: z.string().trim().nullable(),
    name: z.string().trim().nullable(),
  })
  .refine((p) => (p.jerseyNumber ?? "") !== "" || (p.name ?? "") !== "", {
    message: "At least one of jerseyNumber or name is required",
  });

export const changeTeamRequestSchema = z.object({
  teamId: z.string().min(1),
  playerId: z.string().min(1),
  newTeamId: z.string().min(1),
});

export const mergeRequestSchema = z.object({
  teamId: z.string().min(1),
  losingPlayerId: z.string().min(1),
  winningPlayerId: z.string().min(1),
});

export const deletePlayerRequestSchema = z.object({
  teamId: z.string().min(1),
  playerId: z.string().min(1),
});

export const voidEvalRequestSchema = z.object({
  evalId: z.string().min(1),
  voided: z.boolean(),
});

export const evaluationCreateSchema = z.object({
  teamId: z.string().min(1),
  teamName: z.string().min(1),
  playerId: z.string().min(1),
  playerNumber: z.string().nullable(),
  playerName: z.string().nullable(),
  playerType: z.enum(["position", "pitcher"]),
  coachId: z.string().min(1),
  coachEmail: z.string(),
  coachName: z.string().trim().min(1, "Coach name is required"),
  coachCollege: z.string().trim().min(1, "College is required"),
  scores: scoresMapSchema,
  velocity: z
    .object({
      highMph: z.number().min(20).max(90).nullable(),
      lowMph: z.number().min(20).max(90).nullable(),
    })
    .nullable(),
  categoryAverages: z.record(z.string(), z.number()),
  composite: z.number().gt(0),
  notes: z.string(),
});
