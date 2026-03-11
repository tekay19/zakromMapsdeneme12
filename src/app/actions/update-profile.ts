"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import bcrypt from "bcryptjs";
import { z } from "zod";

const ProfileSchema = z.object({
    name: z.string().min(2, "İsim en az 2 karakter olmalıdır.").optional(),
    currentPassword: z.string().optional(),
    newPassword: z.string().min(6, "Yeni şifre en az 6 karakter olmalıdır.").optional(),
});

export async function updateProfile(data: z.infer<typeof ProfileSchema>) {
    const session = await auth();
    const userId = session?.user?.id;

    if (!userId) {
        throw new Error("Oturum açmanız gerekiyor.");
    }

    const { name, currentPassword, newPassword } = ProfileSchema.parse(data);

    const user = await prisma.user.findUnique({
        where: { id: userId },
    });

    if (!user) {
        throw new Error("Kullanıcı bulunamadı.");
    }

    const updateData: any = {};

    if (name) {
        updateData.name = name;
    }

    if (newPassword) {
        if (!currentPassword) {
            throw new Error("Şifre güncellemek için mevcut şifrenizi girmeniz gerekir.");
        }

        if (!user.passwordHash) {
            throw new Error("Bu hesap için şifre tanımlanmamış (Social Login?).");
        }

        const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
        if (!isMatch) {
            throw new Error("Mevcut şifre hatalı.");
        }

        updateData.passwordHash = await bcrypt.hash(newPassword, 10);
    }

    if (Object.keys(updateData).length === 0) {
        return { success: true, message: "Herhangi bir değişiklik yapılmadı." };
    }

    await prisma.user.update({
        where: { id: userId },
        data: updateData,
    });

    return { success: true, message: "Profil başarıyla güncellendi." };
}
