import { prisma } from "../lib/prisma";

interface IdentifyInput {
  email?: string | null;
  phoneNumber?: string | null;
}

interface ConsolidatedContact {
  primaryContatctId: number;
  emails: string[];
  phoneNumbers: string[];
  secondaryContactIds: number[];
}

export async function identifyContact(
  input: IdentifyInput
): Promise<ConsolidatedContact> {
  const { email, phoneNumber } = input;

  // --- Step 1: Find all contacts matching either email or phoneNumber ---
  const matchConditions: object[] = [];
  if (email) matchConditions.push({ email });
  if (phoneNumber) matchConditions.push({ phoneNumber: String(phoneNumber) });

  // If neither is provided, we cannot identify
  if (matchConditions.length === 0) {
    throw new Error("At least one of email or phoneNumber must be provided.");
  }

  const matchedContacts = await prisma.contact.findMany({
    where: {
      OR: matchConditions,
      deletedAt: null,
    },
  });

  // --- Step 2: No existing contacts → create new primary ---
  if (matchedContacts.length === 0) {
    const newContact = await prisma.contact.create({
      data: {
        email: email ?? null,
        phoneNumber: phoneNumber ? String(phoneNumber) : null,
        linkPrecedence: "primary",
        linkedId: null,
      },
    });

    return buildResponse(newContact.id, [newContact]);
  }

  // --- Step 3: Gather all primary IDs from matched contacts ---
  const primaryIds = new Set<number>();
  for (const contact of matchedContacts) {
    if (contact.linkPrecedence === "primary") {
      primaryIds.add(contact.id);
    } else {
      if (contact.linkedId) primaryIds.add(contact.linkedId);
    }
  }

  // --- Step 4: Fetch all contacts belonging to these clusters ---
  const allClusterContacts = await prisma.contact.findMany({
    where: {
      OR: [
        { id: { in: Array.from(primaryIds) } },
        { linkedId: { in: Array.from(primaryIds) } },
      ],
      deletedAt: null,
    },
    orderBy: { createdAt: "asc" },
  });

  // --- Step 5: Determine the true primary (oldest createdAt) ---
  const primaries = allClusterContacts.filter(
    (c) => c.linkPrecedence === "primary"
  );

  // Sort by createdAt ascending: oldest is the true primary
  primaries.sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  const truePrimary = primaries[0];

  // --- Step 6: Demote any other primaries to secondary ---
  const otherPrimaries = primaries.slice(1);

  if (otherPrimaries.length > 0) {
    const otherPrimaryIds = otherPrimaries.map((c) => c.id);

    // Demote other primaries
    await prisma.contact.updateMany({
      where: { id: { in: otherPrimaryIds } },
      data: {
        linkPrecedence: "secondary",
        linkedId: truePrimary.id,
        updatedAt: new Date(),
      },
    });

    // Re-point all contacts that were secondary to the demoted primaries
    await prisma.contact.updateMany({
      where: {
        linkedId: { in: otherPrimaryIds },
        deletedAt: null,
      },
      data: {
        linkedId: truePrimary.id,
        updatedAt: new Date(),
      },
    });
  }

  // --- Step 7: Check if incoming data introduces new info → create secondary ---
  // Re-fetch the latest cluster state after potential merges
  const updatedCluster = await prisma.contact.findMany({
    where: {
      OR: [{ id: truePrimary.id }, { linkedId: truePrimary.id }],
      deletedAt: null,
    },
  });

  const existingEmails = new Set(
    updatedCluster.map((c) => c.email).filter(Boolean)
  );
  const existingPhones = new Set(
    updatedCluster.map((c) => c.phoneNumber).filter(Boolean)
  );

  const hasNewEmail = email && !existingEmails.has(email);
  const hasNewPhone =
    phoneNumber && !existingPhones.has(String(phoneNumber));

  // Only create a new secondary if there is genuinely new info AND
  // the combination doesn't already exactly match an existing contact
  const incomingEmail = email ?? null;
  const incomingPhone = phoneNumber ? String(phoneNumber) : null;

  const exactMatch = updatedCluster.find(
    (c) => c.email === incomingEmail && c.phoneNumber === incomingPhone
  );

  if ((hasNewEmail || hasNewPhone) && !exactMatch) {
    await prisma.contact.create({
      data: {
        email: incomingEmail,
        phoneNumber: incomingPhone,
        linkedId: truePrimary.id,
        linkPrecedence: "secondary",
      },
    });
  }

  // --- Step 8: Fetch final cluster state and build response ---
  const finalCluster = await prisma.contact.findMany({
    where: {
      OR: [{ id: truePrimary.id }, { linkedId: truePrimary.id }],
      deletedAt: null,
    },
    orderBy: { createdAt: "asc" },
  });

  return buildResponse(truePrimary.id, finalCluster);
}

function buildResponse(
  primaryId: number,
  contacts: Array<{
    id: number;
    email: string | null;
    phoneNumber: string | null;
    linkPrecedence: string;
  }>
): ConsolidatedContact {
  const primary = contacts.find((c) => c.id === primaryId);
  const secondaries = contacts.filter((c) => c.id !== primaryId);

  const emails: string[] = [];
  const phoneNumbers: string[] = [];

  // Primary's info comes first
  if (primary?.email) emails.push(primary.email);
  if (primary?.phoneNumber) phoneNumbers.push(primary.phoneNumber);

  for (const contact of secondaries) {
    if (contact.email && !emails.includes(contact.email)) {
      emails.push(contact.email);
    }
    if (contact.phoneNumber && !phoneNumbers.includes(contact.phoneNumber)) {
      phoneNumbers.push(contact.phoneNumber);
    }
  }

  return {
    primaryContatctId: primaryId,
    emails,
    phoneNumbers,
    secondaryContactIds: secondaries.map((c) => c.id),
  };
}
