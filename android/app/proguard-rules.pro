# kotlinx.serialization: keep generated serializers for the app's own classes.
-keepattributes *Annotation*, InnerClasses
-keepclassmembers class app.tavliscore.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class app.tavliscore.**$$serializer { *; }
# OkHttp ships its own rules; silence optional platform warnings.
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
# ML Kit (QR scanner) creates its component registrars by reflection, named only in the manifest.
# R8 full mode keeps the classes but drops their no-argument constructors, and the first scan crashes.
-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }
