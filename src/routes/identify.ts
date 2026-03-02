import { Router, Request, Response } from "express";
import { identifyContact } from "../services/identityService";

const router = Router();

router.post("/identify", async (req: Request, res: Response) => {
  const { email, phoneNumber } = req.body as {
    email?: string | null;
    phoneNumber?: string | number | null;
  };

  // Validate: at least one field must be present and non-null
  const hasEmail = email !== undefined && email !== null && email !== "";
  const hasPhone =
    phoneNumber !== undefined && phoneNumber !== null && phoneNumber !== "";

  if (!hasEmail && !hasPhone) {
    res.status(400).json({
      error: "At least one of 'email' or 'phoneNumber' must be provided.",
    });
    return;
  }

  try {
    const contact = await identifyContact({
      email: hasEmail ? String(email) : null,
      phoneNumber: hasPhone ? String(phoneNumber) : null,
    });

    res.status(200).json({ contact });
  } catch (error: unknown) {
    console.error("Error in /identify:", error);
    const message =
      error instanceof Error ? error.message : "Internal server error";
    res.status(500).json({ error: message });
  }
});

export default router;
