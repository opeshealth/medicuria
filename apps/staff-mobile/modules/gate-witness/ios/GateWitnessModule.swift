import CryptoKit
import ExpoModulesCore
import Foundation
import Security

private struct WitnessFailure: Error {}

private final class ManagedIdentity: NSObject, URLSessionTaskDelegate {
  let identity: SecIdentity
  init(fingerprint: String) throws {
    let query: [String: Any] = [kSecClass as String: kSecClassIdentity, kSecReturnRef as String: true,
                                 kSecMatchLimit as String: kSecMatchLimitAll]
    var items: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &items) == errSecSuccess,
          let identities = items as? [SecIdentity],
          let match = identities.first(where: { item in
            var cert: SecCertificate?
            guard SecIdentityCopyCertificate(item, &cert) == errSecSuccess, let cert else { return false }
            let digest = SHA256.hash(data: SecCertificateCopyData(cert) as Data)
            return digest.map { String(format: "%02x", $0) }.joined() == fingerprint
          }) else { throw WitnessFailure() }
    identity = match
  }
  func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                  completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
    if challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodClientCertificate {
      guard challenge.previousFailureCount == 0 else { completionHandler(.cancelAuthenticationChallenge, nil); return }
      completionHandler(.useCredential, URLCredential(identity: identity, certificates: nil, persistence: .forSession))
    } else {
      completionHandler(.performDefaultHandling, nil)
    }
  }
  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}

public class GateWitnessModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SynqoriaGateWitness")
    AsyncFunction("attest") { (origin: String, challenge: String) async throws -> String in
      let settings = UserDefaults.standard.dictionary(forKey: "com.apple.configuration.managed")
      guard settings?["SynqoriaGateOrigin"] as? String == origin,
            let endpoint = URLComponents(string: origin), endpoint.scheme == "https", endpoint.host != nil,
            endpoint.user == nil, endpoint.password == nil, endpoint.path.isEmpty, endpoint.query == nil, endpoint.fragment == nil,
            let url = URL(string: origin + "/attest"), let fingerprint = settings?["SynqoriaGateIdentitySHA256"] as? String,
            challenge.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { throw WitnessFailure() }
      let delegate = try ManagedIdentity(fingerprint: fingerprint)
      let config = URLSessionConfiguration.ephemeral
      config.httpShouldSetCookies = false
      config.urlCredentialStorage = nil
      let session = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
      defer { session.invalidateAndCancel() }
      var request = URLRequest(url: url, timeoutInterval: 5)
      request.httpMethod = "POST"
      request.setValue("text/plain", forHTTPHeaderField: "Content-Type")
      request.httpBody = challenge.data(using: .ascii)
      let (bytes, response) = try await session.bytes(for: request)
      guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw WitnessFailure() }
      var receipt = Data()
      for try await byte in bytes {
        guard receipt.count < 220 else { throw WitnessFailure() }
        receipt.append(byte)
      }
      guard let value = String(data: receipt, encoding: .ascii) else { throw WitnessFailure() }
      return value
    }
  }
}
