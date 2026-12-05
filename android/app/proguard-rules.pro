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
