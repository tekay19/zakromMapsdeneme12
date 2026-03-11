import nodemailer from "nodemailer";

const smtpUser = process.env.SMTP_USER;
const smtpPass = process.env.SMTP_PASS;
const smtpFrom = process.env.SMTP_FROM ?? "no-reply@zakrom.pro";

function isSmtpConfigured() {
    return Boolean(smtpUser && smtpPass);
}

function getTransporter() {
    return nodemailer.createTransport({
        service: "gmail",
        auth: {
            user: smtpUser,
            pass: smtpPass,
        },
    });
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
    if (!isSmtpConfigured()) {
        console.warn("SMTP not configured. Password reset email suppressed.");
        return;
    }

    const transporter = getTransporter();
    try {
        await transporter.sendMail({
            from: smtpFrom,
            to,
            subject: "Sifre sifirlama talebi",
            text: `Sifrenizi sifirlamak icin bu baglantiya tiklayin: ${resetUrl}`,
            html: `<p>Sifrenizi sifirlamak icin bu baglantiya tiklayin:</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
        });
    } catch (error) {
        console.warn("Password reset email failed.", error);
    }
}

export async function sendVerificationEmail(to: string, verifyUrl: string) {
    if (!isSmtpConfigured()) {
        console.warn("SMTP not configured. Verification email suppressed.");
        return;
    }

    const transporter = getTransporter();
    try {
        await transporter.sendMail({
            from: smtpFrom,
            to,
            subject: "E-posta dogrulama",
            text: `E-postanizi dogrulamak icin bu baglantiya tiklayin: ${verifyUrl}`,
            html: `<p>E-postanizi dogrulamak icin bu baglantiya tiklayin:</p><p><a href="${verifyUrl}">${verifyUrl}</a></p>`,
        });
    } catch (error) {
        console.warn("Verification email failed.", error);
    }
}

export async function sendTwoFactorEmail(to: string, code: string) {
    if (!isSmtpConfigured()) {
        console.warn("SMTP not configured. Two-factor email suppressed.");
        return;
    }

    const transporter = getTransporter();
    try {
        await transporter.sendMail({
            from: smtpFrom,
            to,
            subject: "Giris dogrulama kodu",
            text: `Giris dogrulama kodunuz: ${code}`,
            html: `<p>Giris dogrulama kodunuz:</p><p style="font-size:20px;font-weight:bold;letter-spacing:2px">${code}</p>`,
        });
    } catch (error) {
        console.warn("Two-factor email failed.", error);
    }
}

export async function sendEmailChangeEmail(to: string, verifyUrl: string) {
    if (!isSmtpConfigured()) {
        console.warn("SMTP not configured. Email change message suppressed.");
        return;
    }

    const transporter = getTransporter();
    try {
        await transporter.sendMail({
            from: smtpFrom,
            to,
            subject: "E-posta degisikligi dogrulamasi",
            text: `E-posta adresinizi guncellemek icin bu baglantiya tiklayin: ${verifyUrl}`,
            html: `<p>E-posta adresinizi guncellemek icin bu baglantiya tiklayin:</p><p><a href="${verifyUrl}">${verifyUrl}</a></p>`,
        });
    } catch (error) {
        console.warn("Email change email failed.", error);
    }
}

export async function sendLoginAlertEmail(to: string, ipAddress: string, timeStr: string) {
    if (!isSmtpConfigured()) {
        console.warn("SMTP not configured. Login alert email suppressed.");
        return;
    }

    const transporter = getTransporter();
    try {
        await transporter.sendMail({
            from: smtpFrom,
            to,
            subject: "Hesabiniza yeni bir giris yapildi",
            text: `Hesabiniza ${timeStr} tarihinde yeni bir cihaz/IP uzerinden giris yapilmistir.\nIP Adresi: ${ipAddress}\n\nBu islem size ait degilse lutfen derhal parolanizi degistirin ve tum cihazlardan cikis yapin.`,
            html: `<p>Hesabiniza <strong>${timeStr}</strong> tarihinde yeni bir cihaz/IP uzerinden giris yapilmistir.</p>
                   <p><strong>IP Adresi:</strong> ${ipAddress}</p>
                   <p style="color:red; font-size: 14px; margin-top:20px;">Bu islem size ait degilse lutfen derhal parolanizi degistirin ve profilinizden <b>Tum cihazlardan cikis yap</b> secenegini kullanin.</p>`,
        });
    } catch (error) {
        console.warn("Login alert email failed.", error);
    }
}

export async function sendAdminAlertEmail(to: string, adminEmail: string, targetUserEmail: string, actionDetails: string) {
    if (!isSmtpConfigured()) {
        console.warn("SMTP not configured. Admin alert email suppressed.");
        return;
    }

    const transporter = getTransporter();
    try {
        await transporter.sendMail({
            from: smtpFrom,
            to,
            subject: "[GUVENLIK UYARISI] Hassas Admin Islemi Gerceklesti",
            text: `Sistem uzerinde yetkili bir islem gerceklestirildi:\nYapan Admin: ${adminEmail}\nHedef Kullanici: ${targetUserEmail}\nIslem: ${actionDetails}\n\nBu islem SUPHELI ISE lutfen derhal sisteme mudahale edin.`,
            html: `<p>Sistem uzerinde hassas bir admin islemi gerceklestirildi:</p>
                   <ul>
                    <li><strong>Yapan Admin:</strong> ${adminEmail}</li>
                    <li><strong>Hedef Kullanici:</strong> ${targetUserEmail}</li>
                    <li><strong>Islem:</strong> ${actionDetails}</li>
                   </ul>
                   <p style="color:red; font-size: 14px; margin-top:20px;">Bu islem rutininiz disinda ise veya supheliyse lutfen derhal mudahale ediniz.</p>`,
        });
    } catch (error) {
        console.warn("Admin alert email failed.", error);
    }
}


